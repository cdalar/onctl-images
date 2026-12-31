// cr.onctl.sh: the address of the images as container images.
// `cr.onctl.sh/debian-slim` is `ghcr.io/cdalar/debian-slim`, which is where
// publish-oci-images.yml pushes and where the images stay: this only
// answers the registry API's read side under a name that is onctl's and
// outlives where they are hosted.
//
// A pull asks for a manifest and then for the blobs it names. Manifests
// are passed through. A blob is ghcr's own redirect to GitHub's storage,
// handed on as it is, so the layers never pass through this Worker.
//
// ghcr wants a token even for a public package. The Worker gets the
// anonymous one itself, so a client pulls with no login and no token
// exchange -- which is also why a private package is simply not found
// here: there is no login to pass on.

const UPSTREAM = "https://ghcr.io";
const OWNER = "cdalar";

// /v2/<image>/<manifests|blobs>/<reference>, or /v2/<image>/tags/list.
const ROUTE = /^\/v2\/([a-z0-9]+(?:[._-][a-z0-9]+)*)\/(?:(manifests|blobs)\/([A-Za-z0-9_][A-Za-z0-9._:-]*)|tags\/list)$/;

// The headers a registry client reads off a manifest or a blob.
const PASSED = ["content-type", "content-length", "docker-content-digest", "etag", "location", "link"];

// Tokens by image, for this isolate. ghcr's last five minutes.
const TOKEN_TTL_MS = 4 * 60 * 1000;
const tokens = new Map();

function registryError(status, code, message) {
  return Response.json(
    { errors: [{ code, message }] },
    { status, headers: { "docker-distribution-api-version": "registry/2.0" } },
  );
}

async function pullToken(image) {
  const cached = tokens.get(image);
  if (cached && cached.expires > Date.now()) return cached.token;
  const res = await fetch(`${UPSTREAM}/token?service=ghcr.io&scope=repository:${OWNER}/${image}:pull`);
  if (!res.ok) return null;
  const { token } = await res.json();
  if (!token) return null;
  tokens.set(image, { token, expires: Date.now() + TOKEN_TTL_MS });
  return token;
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/") {
      return Response.redirect("https://github.com/cdalar/onctl-images#readme", 302);
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      // Read-only: images are pushed to ghcr by CI, never through here.
      return registryError(405, "UNSUPPORTED", "cr.onctl.sh is read-only");
    }
    if (url.pathname === "/v2" || url.pathname === "/v2/") {
      // No challenge: there is nothing to log in to.
      return Response.json({}, { headers: { "docker-distribution-api-version": "registry/2.0" } });
    }
    const m = ROUTE.exec(url.pathname);
    if (!m) return registryError(404, "NAME_UNKNOWN", "no such image");
    const image = m[1];

    const token = await pullToken(image);
    if (!token) return registryError(404, "NAME_UNKNOWN", `no image ${image}`);

    const headers = new Headers({ authorization: `Bearer ${token}` });
    const accept = request.headers.get("accept");
    if (accept) headers.set("accept", accept);
    const upstream = await fetch(`${UPSTREAM}/v2/${OWNER}/${url.pathname.slice("/v2/".length)}${url.search}`, {
      method: request.method,
      headers,
      redirect: "manual", // a blob's redirect is the client's to follow
    });

    if (upstream.status === 401 || upstream.status === 403) {
      // Private, or not there: the same to someone with no login.
      tokens.delete(image);
      return registryError(404, "NAME_UNKNOWN", `no image ${image}`);
    }
    const out = new Headers({ "docker-distribution-api-version": "registry/2.0" });
    for (const h of PASSED) {
      const v = upstream.headers.get(h);
      if (v) out.set(h, v);
    }
    return new Response(upstream.body, { status: upstream.status, headers: out });
  },
};

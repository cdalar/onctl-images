# onctl-images

The images an onctl box boots, and the tool that builds and publishes
them to the R2 bucket behind images.onctl.sh. Copied from
boxctl-io/boxctl-images (with its history) so onctl's images have their
own home: Firecracker boxes boot the ext4 rootfs images, and onctl's
`ac` provider the same images as OCI images on ghcr. Only the current build
of each image is published: a new one replaces it at the same key. Boxes
here are sandboxes, with no backup that needs its exact base image, which
is why boxctl-images keeps every build and this doesn't.

- `images/<name>/`: one directory per image -- `image.json` (the catalog
  definition) and its `Dockerfile`; `validate` rejects a rootfs image
  without one. Only the kernel has a bake script
  (`scripts/images/bake-kernel-image.sh`). `images/common/install.sh`
  is what every box rootfs needs; every Dockerfile runs it first.
  `images/agent-common` is the box side of GitHub forwarding and run
  status, which `claude-agent` and `claude-agent-alpine` both copy in.
- `cmd/boxctl-image`: `validate`, `matrix`, `build`, `convert`,
  `publish`, `publish-bundle`. See README.md, docs/reference.md and docs/plans/.
- `imagecatalog`: the definitions and the published manifests' schema.
  boxctl-vms depends on this package; keep its exported API stable and
  bump the dependency there when it changes. `SmallestBoxDiskMiB` mirrors
  the server's smallest box size, checked by a test in boxctl-vms.
- `registry-proxy`: the Cloudflare Worker behind `cr.onctl.sh`, which
  serves `ghcr.io/cdalar/<name>` as `cr.onctl.sh/<name>`. Deployed by
  hand (`npx wrangler deploy`); nothing in CI runs or tests it.
- `objectstore`: the S3/R2 client `publish` uses (boxctl-vms uses it too).

CI: `build.yml`/`lint.yml` on every PR; `build-fc-images.yml` and
`build-fc-kernel.yml` bake and publish to R2 on a push to main that
changes an image; `publish-oci-images.yml` pushes each Dockerfile image a
push rebuilds to `ghcr.io/cdalar/<name>` for amd64 and arm64 (not `vscode`). `offline-bundle.yml` makes and
publishes onctl's offline bundle, on GitHub's runners (it needs KVM). The
rest run on the `onctl-2` self-hosted pool (the onctl-runners GitHub App must be
installed on this repository). Publishing needs the `CF_ACCESS_KEY`,
`CF_SECRET_ACCESS_KEY` and `CF_S3_ENDPOINT` repository secrets.

Conventions: comments say why, not what; tests encode intent; one PR per
change; match the existing style.

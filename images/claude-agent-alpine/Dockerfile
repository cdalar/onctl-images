# claude-agent on Alpine: the same tools a coding agent's run needs,
# baked in, so onctl's setup (pkg/run's Agent.SetupScript) finds
# everything there and installs nothing on a box's first use -- which a
# box without internet access couldn't. See images/claude-agent/Dockerfile
# for why each of these is here; this file says only what differs.
#
# FROM the alpine image here, which already boots (OpenRC, sshd, chrony)
# and has bash: Claude Code's installer and the shell a session is left
# with are bash.
#
# musl, not glibc: a binary built for Debian doesn't start here. That is
# why Chromium is Alpine's own, below, and why a project whose toolchain
# ships glibc binaries wants claude-agent instead.
FROM alpine
# openssh-client-default is the ssh git uses; procps-ng, coreutils and
# less replace busybox's, whose ps, tail and less lack options scripts
# written on Debian use (onctl's apply scripts need tail --pid, and run
# through sudo). libstdc++ and libgcc are what musl builds of other tools
# (OpenCode's) link to.
RUN apk add --no-cache \
      git openssh-client-default rsync jq ripgrep make \
      procps-ng less file unzip xz zstd coreutils sudo \
      github-cli tmux curl socat libstdc++ libgcc

# herdr, as images/common/install.sh puts it on the Debian images: the
# same release binary, which is static. Bump the version and both sums
# there and here together.
ARG TARGETARCH
ARG HERDR_VERSION=0.9.5
ARG HERDR_SHA256_amd64=14d9e8bc8b4a9e0118d77c32266f76d461f09b40342eb23752960bd89f59929d
ARG HERDR_SHA256_arm64=17d7536f2da50859523680ef279dffcac8e4a235f4e46fe8da6c2ec44141897c
RUN case "$TARGETARCH" in amd64) herdr=x86_64 sha=$HERDR_SHA256_amd64;; arm64) herdr=aarch64 sha=$HERDR_SHA256_arm64;; *) echo "no herdr checksum for $TARGETARCH" >&2; exit 1;; esac \
 && curl -fsSL -o /usr/local/bin/herdr "https://github.com/herdrdev/herdr/releases/download/v${HERDR_VERSION}/herdr-linux-${herdr}" \
 && echo "${sha}  /usr/local/bin/herdr" | sha256sum -c - \
 && chmod 0755 /usr/local/bin/herdr \
 && install -d -m 0755 /root/.config/herdr \
 && printf '%s\n' '# boxctl: no first-run screen on a box' 'onboarding = false' >/root/.config/herdr/config.toml \
 && herdr --version

# Evidence tools. Playwright is the version claude-agent pins, but its
# Chromium is a glibc build: Alpine's chromium package is installed
# instead and put where Playwright looks for its own
# (playwright-chromium.js), so a script's `chromium.launch()` is the same
# on both images. It is whatever version Alpine has, older than the one
# Playwright was released with; the build fails if the two stop working
# together -- a build for its own architecture, that is (BUILDARCH), the
# only kind the browser starts in. Playwright's ffmpeg is static and runs as it is.
#
# agg has a musl build for x86_64 only, and building it from source for
# arm64 takes longer under emulation than the publish job has: the arm64
# container image has asciinema without it. musl has no locales to set:
# its C locale is UTF-8 already, which is all asciinema asks for.
ARG BUILDARCH
ARG PLAYWRIGHT_VERSION=1.65.0
ARG AGG_VERSION=1.9.0
ARG AGG_SHA256_amd64=ddcbf6ca044c8ac3a434dcb9ee89fb9e3be87209982b7c2adb55f782e8f0f390
RUN --mount=target=/boxctl \
    apk add --no-cache python3 asciinema nodejs npm chromium font-freefont \
 && if [ "$TARGETARCH" = amd64 ]; then \
      curl -fsSL -o /usr/local/bin/agg "https://github.com/asciinema/agg/releases/download/v${AGG_VERSION}/agg-x86_64-unknown-linux-musl" \
      && echo "${AGG_SHA256_amd64}  /usr/local/bin/agg" | sha256sum -c - \
      && chmod 0755 /usr/local/bin/agg && agg --version; \
    fi \
 && PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install -g "playwright@${PLAYWRIGHT_VERSION}" \
 && ln -s "$(npm root -g)" /root/node_modules \
 && playwright install ffmpeg \
 && node /boxctl/playwright-chromium.js "$([ "$BUILDARCH" = "$TARGETARCH" ] || echo no-launch)" \
 && npm cache clean --force \
 && python3 --version && asciinema --version

# Claude Code: its installer picks its musl build. The PATH line is the
# one onctl's setup looks for in .bashrc, word for word.
RUN curl -fsSL https://claude.ai/install.sh | bash \
 && /root/.local/bin/claude --version \
 && echo 'export PATH="$HOME/.local/bin:$PATH"' >>/root/.bashrc

# The box side of GitHub credential forwarding and of a run's status, the
# files claude-agent has. Alpine's sshd_config reads sshd_config.d too.
COPY --from=agent-common --chmod=0755 git-credential-boxctl gh boxctl-status /usr/local/bin/
COPY --from=agent-common boxctl-forwarding.conf /etc/ssh/sshd_config.d/
RUN grep -q '^Include /etc/ssh/sshd_config.d/\*.conf' /etc/ssh/sshd_config \
 && mkdir -p -m 0700 /root/.boxctl \
 && git config --system credential.https://github.com.helper boxctl \
 && git config --system url.https://github.com/.insteadOf git@github.com: \
 && git config --system --add url.https://github.com/.insteadOf ssh://git@github.com/

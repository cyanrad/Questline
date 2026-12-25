#!/bin/sh
# Says which version a build on GitHub is: that of its tag, such as v1.2.0, or the one in build/config.yml with the
# number of the run as its last part. The apps compare it to find out whether there is a newer one, so it may only
# ever go up.
set -eu
case "${GITHUB_REF:-}" in
  refs/tags/v*) echo "${GITHUB_REF#refs/tags/v}" ;;
  *) echo "$(sed -n 's/^  version: "\([0-9]*\.[0-9]*\)\..*/\1/p' "$(dirname "$0")/config.yml").${GITHUB_RUN_NUMBER:?}" ;;
esac

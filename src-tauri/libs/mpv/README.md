# libmpv

Enten plays videos with libmpv, the library of [mpv](https://mpv.io). It is a file of its own, `libmpv-2.dll`, that Enten loads when something plays. You may replace it with another build of the same interface (client API 2).

- **License:** libmpv is under the LGPL 2.1 or later, and the FFmpeg inside it under the LGPL 3. The texts are beside this file. This build has none of the parts that are only under the GPL (`-Dgpl=false`).
- **Build:** `mpv-dev-lgpl-x86_64-20261228-git-ec8b33a694` of <https://github.com/zhongfly/mpv-winbuild>, which also has the recipe.
- **Source:** <https://github.com/mpv-player/mpv/tree/ec8b33a694> and <https://github.com/FFmpeg/FFmpeg>.
- **Anime4K** (MIT, <https://github.com/bloc97/Anime4K>): its license is in `Anime4K-LICENSE.txt`.

While you develop, `bun run fetch-mpv` downloads the file and checks it. Without it everything else works, and Enten's own player says that it is missing.

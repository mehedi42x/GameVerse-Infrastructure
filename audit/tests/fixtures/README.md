# Fixtures
Fake credentials only. `.txt` suffix keeps vulnerable C++ out of every build.
Expected: strcpy+system+malloc+secret flagged; clean fixture passes;
workflow fixture flags pull_request_target/write-all/unpinned/curl-pipe-shell;
wasm fixture flags env.system but not gv.gv_message.

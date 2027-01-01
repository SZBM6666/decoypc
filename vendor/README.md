# Engines

These files were made by others. They are stored here so that the page loads nothing from other servers.

| File | What it is | Licence | Source |
| --- | --- | --- | --- |
| `unicorn.js` | Unicorn x86/x64 processor emulator 2.1.4, compiled to WebAssembly | GPL-2.0, see `../sandbox/LICENSE` | [release v2.1.4](https://github.com/AlexAltea/unicorn.js/releases/tag/v2.1.4), file `unicorn_x86.js`, [source code](https://github.com/AlexAltea/unicorn.js/tree/v2.1.4) |
| `quickjs.js` | QuickJS JavaScript engine, compiled to WebAssembly | MIT | npm `quickjs-emscripten-core` 0.32.0 and `@jitl/quickjs-singlefile-browser-release-sync` 0.32.0 |
| `lua54.js` | Lua 5.4, compiled to WebAssembly | MIT | npm `wasmoon` 1.16.0 |
| `pyodide/` | CPython, compiled to WebAssembly by Pyodide 314.0.8 | MPL-2.0, CPython itself: PSF-2.0 | npm `pyodide` 314.0.8, [source code](https://github.com/pyodide/pyodide/tree/314.0.8) |
| `sevenzip.js` | 7-Zip 25.01, compiled to WebAssembly by JS7z 2.5.0 | LGPL-2.1-or-later with the unRAR restriction, see `sevenzip.LICENSE.txt` | [release v2.5.0](https://github.com/GMH-Code/JS7z/releases/tag/v2.5.0) |
| `openjdk.js` | 89 small classes and interfaces and the list of public types of the OpenJDK 21.0.13.1+2 class library (Eclipse Temurin). Only the fake PC for Java programs runs them | GPL-2.0 with the Classpath Exception, see `openjdk.LICENSE.txt`; Copyright (c) Oracle and/or its affiliates and others | [Temurin 21](https://adoptium.net/temurin/releases/?version=21), [source code](https://github.com/adoptium/jdk21u/tree/8799347eca78) |

## Changes

`unicorn.js`: the release file has SHA-256 `643adbbb0c77eadb71182f116c9da0860814221a25194dac3ed561589929ef6d`. Three things were changed on 25 December 2026: `HEAPU8` is also stored on the module object, a first line makes it load in Node as an ES module, and a last line exports it.

`quickjs.js` and `lua54.js` are bundles. `build/quickjs.mjs` and `build/lua54.mjs` create them with esbuild. The Lua bundle holds its WebAssembly inside the file, so it makes no request.

`pyodide/`: `build/pyodide.mjs` stores the WebAssembly and the Python library inside JavaScript files and blocks the places that would run text as JavaScript.

`sevenzip.js`: `build/sevenzip.mjs` removes the network and Node parts and stores the WebAssembly inside the file. The WebAssembly itself was not changed.

`openjdk.js`: `build/openjdk.mjs` takes the class files out of the unpacked modules of the runtime, removes line numbers, names of local variables and annotations, and packs them. The code of the methods was not changed. `openjdk.js` also holds a list of the types with their parents and generic signatures.

| File | SHA-256 |
| --- | --- |
| `unicorn.js` | `7f90fb3145c40fda764f62c779c4835d6e7380c5261f45b0a336494e7ed97389` |
| `quickjs.js` | `b84b8293f54d2708dfe3b81d92ebe270b5e456daadf9f7e6af89576fe3e83b52` |
| `lua54.js` | `0622b78e2d05fe4007d5cc91e12859405b2e0a174f6a7fbac7f0342f4bed4ff3` |
| `sevenzip.js` | `8eba093606231310e47054d77f73c910c603c17e0ea717b4a30ae3fdb2929a13` |
| `openjdk.js` | `dc2211604c42c92d12c0df3c12dadbcd17576766baeff7f0b9c864172340858a` |
| `pyodide/pyodide.asm.mjs` | `3524d89612d63c61e289be056d659a301c10f9f0809ec657265f3813f804c962` |
| `pyodide/pyodide.mjs` | `f126304e074782d62ef847d3f2d6c4e89872fa265b6d0e5ec8abdcb0699caf3d` |
| `pyodide/stdlib.js` | `bec7f3fe31f495a925bd2ecb4cfd8ae5d73971983b5e1b44a68839131c8e0370` |
| `pyodide/wasm.js` | `5bb6894f6f0efb8fd30fdbf8ba75f0b6a502183faa176c51a36c12c0ceb3d621` |

## MIT notices

- QuickJS: Copyright (c) 2017-2025 Fabrice Bellard, Copyright (c) 2017-2025 Charlie Gordon
- quickjs-emscripten: Copyright (c) 2019-2024 Jake Teton-Landis
- wasmoon: Copyright (c) 2023 Gabriel Francisco
- Lua: Copyright (c) 1994-2024 Lua.org, PUC-Rio

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

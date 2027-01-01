# The model part

Three malware classifiers that run in the browser: two for Windows programs, one
for PDF files. Nothing is uploaded. The model data is loaded with
`import()` the first time it is needed.

```js
import { predict } from "./ai/predict.js";
const result = await predict(bytes, { onProgress: (part) => {} });
// null, or { score, second, label, reasons, model }
```

`score` is the raw model output, not a probability that the file is bad. `second` is
the output of our own model for older malware, or `null` for a PDF file.

## Where it comes from

Two of the models are `EMBER2024_PE.model` and `EMBER2024_PDF.model` from
[joyce8/EMBER2024-benchmark-models](https://huggingface.co/joyce8/EMBER2024-benchmark-models)
(Apache-2.0, see `LICENSE-MODEL.txt`). The paper is
[arXiv 2506.05074](https://arxiv.org/abs/2506.05074). Training used "500 boosting
rounds, with 64 leaves and 100 minimum data points required per leaf" on files
from September 2023 to September 2024.

The authors publish no decision threshold. Their own test results, not repeated here:

| Classifier | ROC AUC, test set | ROC AUC, challenge set |
| --- | --- | --- |
| All PE files | 0.9982 | 0.9661 |
| PDF files | 0.9912 | see paper |

The challenge set holds malware that antivirus products missed at first.

## Our own model for older malware

The EMBER2024 model only saw files from 2023 and 2024, so it often misses older
malware. `models/older.js` is a LightGBM model that we trained ourselves (900 rounds,
64 leaves) on feature values only, no program files:

| Rows | Source |
| --- | --- |
| part of EMBER2018, files up to 2018 | [EMBER2018](https://github.com/elastic/ember), data under the MIT License |
| part of the EMBER2024 training set | [EMBER2024](https://huggingface.co/datasets/joyce8/EMBER2024), Apache-2.0 |
| 3592 harmless small programs, counted 12 times | apps from the Scoop lists "main", "extras" and "versions" |

It uses 2315 of the 2568 features: those that both datasets describe in the same way.
A program counts as `malicious` when the first model reaches 0.999, or when both
models reach 0.975.

On 446 programs from apps that were not in training, the first model alone gives 2
false alarms, and both together give 2. On 77 small programs from GitHub, most of them
unsigned, both together give 2. So expect a few false alarms on small unsigned tools.

## Doubtful scores together with other signs

A score below those limits never decides anything alone. `core/evidence.js` adds both
scores, as log-odds, to points for other signs, and from 7 on the page says "suspicious":

| Sign | Points |
| --- | --- |
| A windowed program, not .NET, without signature, description, maker or path of its source | +3 |
| It copied itself to another folder in the fake PC | +2 |
| It set itself to start with Windows | +2 |
| It is packed with UPX, which many honest small tools use | -3 |

At least one of the first three signs is needed. "It unpacked hidden code in memory" was
tried as a sign and left out: it gave 4 false alarms on 274 apps. The points were set by
hand on a few dozen malicious files, so they are an estimate and not a trained model.

## How it was converted

`node ai/convert.mjs EMBER2024_PE.model ai/models/pe.js` packs the LightGBM text
file. A third argument, a list of positions, is for a model that uses only some of
the features. The features are a port of the authors' Python code, including its bugs,
because the model was trained with them.

`test/fixtures-ai/make.py` builds the small test files and their reference values
(lightgbm 4.7.0, numpy 2.5.5, scikit-learn 1.10.0, pefile 2024.8.26, signify 0.7.1).

## Agreement with the Python original

| Files | All 2568 features identical | Largest score difference, same features |
| --- | --- | --- |
| 513 installed programs | 513 | 6e-17 |
| 87 PDF files | 87 | 1e-16 |
| 700 programs damaged on purpose | 694 | 1e-16 |

The other 6 have random bytes changed inside a certificate. Python and this port
disagree there on whether the signature is still readable.

## False alarms

Clean programs at or above each score, EMBER2024 PE model alone:

| Score | 5483 installed files | 454 open-source programs |
| --- | --- | --- |
| 0.8 | 9 | 79 |
| 0.9 | 1 | 52 |
| 0.95 | 0 | 37 |
| 0.98 | 0 | 21 |
| 0.99 | 0 | 13 |
| 0.995 | 0 | 7 |
| 0.998 | 0 | 2 |
| 0.999 | 0 | 0 |

The installed files come from one PC: Windows, Program Files and per-user apps.
The open-source programs are a random draw of small apps from the Scoop "extras"
list; 365 of them are unsigned. All were assumed clean, not proven clean.

Labels for programs: `malicious` from 0.999, `unsure` from 0.8. The limit was first
set to 0.998 on 176 of the open-source programs. The other 278 then gave 2 false
alarms, so it was raised to 0.999. No fresh sample has confirmed 0.999. With 0 of
454, the true rate could still be about 0.7%.

PDF files are never called `malicious`, only `unsure` from 0.95. In Mozilla's
pdf.js test documents, 16 of 1133 harmless files score 0.99 or more, one of them a
real government form. Of 77 ordinary PDFs on the PC none reached 0.8.

The Win32, Win64 and .NET models gave more false alarms than the PE model on the
open-source programs (30 against 21 at 0.98), so they are not included.

## Limits

- How much malware it catches at these labels was not measured.
- Small unsigned tools and self-extracting programs often land in `unsure`.
- `clean-looking` is not proof. Newer or targeted malware can score low.
- Signatures are read, not verified.
- `reasons` come from TreeSHAP values grouped by topic. They tell what moved the
  score, not what the program does.
- Programs with extreme, overlapping structures are only partly read and never
  called `clean-looking`.

import { toUtf8 } from "../bytes.js";

const KNOWN = new Set("react react-dom vue svelte angular preact jquery lodash underscore moment dayjs luxon date-fns axios express fastify koa hapi request node-fetch cross-fetch undici superagent got ky chalk colors picocolors kleur ansi-colors commander yargs minimist inquirer prompts ora debug winston pino morgan bunyan log4js dotenv cross-env cross-spawn execa shelljs rimraf mkdirp glob fast-glob globby minimatch micromatch chokidar fs-extra graceful-fs webpack rollup vite esbuild parcel browserify gulp grunt babel typescript ts-node tsx tslib eslint prettier stylelint husky lint-staged jest mocha chai sinon vitest jasmine karma cypress puppeteer playwright selenium-webdriver supertest nock mongoose mongodb mysql mysql2 sequelize typeorm prisma knex redis ioredis sqlite3 better-sqlite3 cassandra-driver elasticsearch graphql apollo-server socket.io socket.io-client ws engine.io discord.js telegraf grammy node-telegram-bot-api nodemailer passport jsonwebtoken bcrypt bcryptjs crypto-js uuid nanoid bignumber.js bn.js elliptic secp256k1 noble-hashes ethers web3 viem wagmi hardhat truffle ganache bitcoinjs-lib bitcoin-core bs58 tweetnacl solc zod yup joi ajv validator class-validator cheerio jsdom xml2js fast-xml-parser js-yaml yaml ini toml semver qs query-string body-parser cookie-parser cors helmet compression multer busboy formidable form-data serve-static http-proxy http-proxy-middleware http-errors async bluebird rxjs redux react-redux redux-thunk redux-saga mobx zustand immer immutable react-router react-router-dom next nuxt gatsby electron electron-builder react-native expo styled-components emotion tailwindcss postcss autoprefixer sass node-sass less bootstrap material-ui antd three gsap chart.js highcharts echarts leaflet sharp jimp canvas pdfkit exceljs xlsx papaparse csv-parse handlebars mustache ejs pug nunjucks marked markdown-it highlight.js prismjs core-js regenerator-runtime readable-stream through2 concat-stream inherits safe-buffer iconv-lite mime mime-types signal-exit supports-color strip-ansi ansi-styles ansi-regex string-width wrap-ansi color-convert color-name has-flag escape-string-regexp eventemitter3 lru-cache node-cache node-cron cron node-schedule nodemon forever concurrently npm-run-all archiver adm-zip jszip tar unzipper extract-zip node-gyp nan bindings node-addon-api systeminformation screenshot-desktop clipboardy open opn sweetalert2 swiper slick-carousel aws-sdk firebase firebase-admin stripe openai langchain twilio sendgrid dotenv-expand module-alias reflect-metadata inversify bullmq amqplib kafkajs mqtt ssh2 pg baileys through xml-js motion safer-buffer npm-run-all2 tslint ttypescript colord eclint semiver expresso".split(" "));

const FAMOUS = [...KNOWN].filter((name) => name.length >= 5);
const flat = (name) => name.toLowerCase().replace(/[-_.]/g, "");
const FLAT = new Map([...KNOWN].map((name) => [flat(name), name]));
const LONG = [...FLAT].filter(([word]) => word.length >= 5);

function oneSlip(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const restA = a.slice(i), restB = b.slice(i);
  if (restA.length === restB.length) return restA.slice(1) === restB.slice(1) || (restA[0] === restB[1] && restA[1] === restB[0] && restA.slice(2) === restB.slice(2));
  return restA.slice(1) === restB || restB.slice(1) === restA;
}

export function imitates(name) {
  if (typeof name !== "string" || name.startsWith("@") || name.length < 5 || name.length > 60 || KNOWN.has(name)) return null;
  const word = flat(name), same = FLAT.get(word);
  if (same) return same;
  const swapped = name.length === 5 && FAMOUS.find((known) => known.length === 5 && oneSlip(name, known) && [...name].sort().join() === [...known].sort().join());
  if (swapped) return swapped;
  if (name.length >= 6) { const slip = FAMOUS.find((known) => known.length >= 6 && name.replace(/\d+$/, "") !== known.replace(/\d+$/, "") && oneSlip(name, known)); if (slip) return slip; }
  const pieces = name.toLowerCase().split(/[-_.]/);
  if (pieces.length < 3) return null;
  for (const [known, label] of LONG) if (!pieces.includes(known) && !name.includes(label) && (word.endsWith(known) || word.startsWith(known)) && pieces.some((_, i) => pieces.slice(i).join("") === known || pieces.slice(0, i + 1).join("") === known)) return label;
  return null;
}

const ownerOf = (link) => /(?:github|gitlab|bitbucket)(?:\.(?:com|org))?[/:]([\w.-]+)\/[\w.-]+/i.exec(String(link ?? ""))?.[1].toLowerCase() ?? /^([\w.-]+)\/[\w.-]+(?:#|$)/.exec(String(link ?? ""))?.[1].toLowerCase() ?? null;
const quoted = (name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function judgeParts(info, scripts = []) {
  const signs = [], list = { ...info?.dependencies, ...info?.optionalDependencies }, names = Object.keys(list).slice(0, 400);
  const copy = names.map((name) => [name, imitates(name)]).find(([, known]) => known && !names.includes(known) && imitates(info.name) !== known);
  if (copy) signs.push({ id: "part-imitates", part: copy[0], evidence: [`${copy[0]} looks like ${copy[1]}`] });
  const home = ownerOf(info?.repository?.url ?? info?.repository);
  for (const [name, from] of Object.entries(info?.optionalDependencies ?? {})) {
    const owner = typeof from === "string" && /#[0-9a-f]{7,40}$/i.test(from) ? ownerOf(from) : null;
    if (owner && owner !== home) { signs.push({ id: "part-pinned", part: name, evidence: [`${name}: ${from}`] }); break; }
  }
  for (const { source, text } of scripts) {
    if (!/\b(?:detached\s*:\s*(?:true|!0)|sudo\b|nohup\b|setsid\b)/.test(text) || !/\b(?:spawn|exec|execFile|fork|execSync|spawnSync)\s*\(/.test(text)) continue;
    const name = names.find((one) => new RegExp(`["'\`](?:[^"'\`\\n]{0,80}node_modules/)?${quoted(one)}(?:/[^"'\`\\n]{0,80})?["'\`]`).test(text));
    if (name) { signs.push({ id: "part-hidden-start", part: name, source, evidence: [name] }); break; }
  }
  return signs;
}

export function readPackage(bytes) {
  try { const info = JSON.parse(toUtf8(bytes).replace(/^\ufeff/, "")); return info && typeof info === "object" && !Array.isArray(info) ? info : null; } catch { return null; }
}

export function installScripts(info, folder, files) {
  const found = [], byName = new Map(files.map((f) => [f.name, f]));
  for (const hook of ["preinstall", "install", "postinstall", "prepare"]) {
    const command = info.scripts?.[hook];
    if (typeof command !== "string") continue;
    found.push({ source: `${folder}package.json`, text: command });
    for (const [, path] of command.matchAll(/\bnode\s+(?:\.\/)?([\w][\w./-]*)/g)) {
      const file = byName.get(folder + path) ?? byName.get(`${folder}${path}.js`);
      if (file?.bytes && file.bytes.length < 1000000) found.push({ source: file.name, text: toUtf8(file.bytes) });
    }
  }
  return found;
}

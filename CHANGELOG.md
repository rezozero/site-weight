# Changelog

All notable changes to site-weight will be documented in this file.

## [4.0.0](https://github.com/rezozero/site-weight/compare/3.0.0...4.0.0) - 2026-12-17

### ⚠ Breaking changes

- Site-weight needs Node 22.15 or later, the first Node 22 release with module.registerHooks().

### Bug Fixes

-  [**breaking**]replace module.register() with module.registerHooks() ([#23](https://github.com/rezozero/site-weight/issues/23)) - ([61684a0](https://github.com/rezozero/site-weight/commit/61684a083b86210ce5916adf63a0fe97992adc34))

### Features

- emulate a mobile device (device scale factor, user agent, touch) ([#26](https://github.com/rezozero/site-weight/issues/26)) - ([372d997](https://github.com/rezozero/site-weight/commit/372d997a83c2e8d3a716c7885d06f0d1053e9db2))
- add --check to validate a journey before measuring it ([#20](https://github.com/rezozero/site-weight/issues/20)) - ([7af16d9](https://github.com/rezozero/site-weight/commit/7af16d933857f9bf3c19cadc224952d0f617cff4))

### Refactor

- share the browser setup and the actions between a measured run and --check ([#22](https://github.com/rezozero/site-weight/issues/22)) - ([ac9d347](https://github.com/rezozero/site-weight/commit/ac9d347e2cf6566b9603d046d9ad38040310ac31))

## [3.0.0](https://github.com/rezozero/site-weight/compare/2.1.0...3.0.0) - 2026-12-01

### ⚠ Breaking changes

- Let callers choose the Playwright version and the browser, and record versions in reports ([#18](https://github.com/rezozero/site-weight/issues/18))

### Features

-  [**breaking**]let callers choose the Playwright version and the browser, and record versions in reports ([#18](https://github.com/rezozero/site-weight/issues/18)) - ([74b2b6c](https://github.com/rezozero/site-weight/commit/74b2b6ccc4a4678ff9bc9d4da00efd80364bbb6a))

## [2.1.0](https://github.com/rezozero/site-weight/compare/2.0.0...2.1.0) - 2026-11-23

### Features

- add greenhouse gas and water columns to the reports ([#16](https://github.com/rezozero/site-weight/issues/16)) - ([bf296f4](https://github.com/rezozero/site-weight/commit/bf296f43b34c1f89b1eca2bc6f3e458f237a3210))

## [2.0.0](https://github.com/rezozero/site-weight/compare/1.0.0...2.0.0) - 2026-11-18

### ⚠ Breaking changes

- Measure and score pages like EcoIndex_python ([#12](https://github.com/rezozero/site-weight/issues/12))
- Write each run to reports/<date>_<journey>/ ([#10](https://github.com/rezozero/site-weight/issues/10))
- Require Node.js 22 or later (1.0.0 accepted 18.12)
- Remove the `main` entry point and `src/index.js`: the package is a CLI only

### Bug Fixes

-  [**breaking**]measure and score pages like EcoIndex_python ([#12](https://github.com/rezozero/site-weight/issues/12)) - ([26f2f23](https://github.com/rezozero/site-weight/commit/26f2f23acd59e717c96d789e49e6cf587b9614ef))
- count each ResourceTiming entry in one step only - ([e686895](https://github.com/rezozero/site-weight/commit/e686895c5bf9e00414d44190c6467a34ebc8e94a))
- create the run folder only once the journey has run - ([0f93222](https://github.com/rezozero/site-weight/commit/0f9322229a86d6a1ebcc5c31736af1b371103a92))
- load local ES modules imported by journey.js as ES modules ([#9](https://github.com/rezozero/site-weight/issues/9)) - ([1d10542](https://github.com/rezozero/site-weight/commit/1d10542e6737df85295f9e306cdcbf0a89f294f0))
- make the cumulative mode count the journey since its start ([#6](https://github.com/rezozero/site-weight/issues/6)) - ([ec766b9](https://github.com/rezozero/site-weight/commit/ec766b90f907936eaac050c90c6d0c804660fa30))
- align the technical CSV average row with its header ([#2](https://github.com/rezozero/site-weight/issues/2)) - ([10532a2](https://github.com/rezozero/site-weight/commit/10532a2d14c1184cdb11ed01b9b3ecbaf9d4acf1))
- measure the decompressed size within each step window ([#3](https://github.com/rezozero/site-weight/issues/3)) - ([1173c82](https://github.com/rezozero/site-weight/commit/1173c825173cc7b6b2536801ba8c30bf624c2874))
- validate startUrl and warn when the first step has actions ([#4](https://github.com/rezozero/site-weight/issues/4)) - ([89d47c6](https://github.com/rezozero/site-weight/commit/89d47c6ab07733f4043b5ff97e891ffa7486bc77))
- close the browser when a journey fails ([#5](https://github.com/rezozero/site-weight/issues/5)) - ([3968b4b](https://github.com/rezozero/site-weight/commit/3968b4bdedc796c5b27fe0972a5eaaf4900e31a3))
- make the npm package usable from any project ([#1](https://github.com/rezozero/site-weight/issues/1)) - ([8ee5da2](https://github.com/rezozero/site-weight/commit/8ee5da29e38f88dd82fac41865dad921c27e6c95))

### Documentation

- document actions, scroll keys and step timeout behaviour - ([f94783b](https://github.com/rezozero/site-weight/commit/f94783bc611f9da0d68f1cf89f6bee5b44a43e54))

### Features

- score the whole journey with an average page view EcoIndex ([#11](https://github.com/rezozero/site-weight/issues/11)) - ([d0a4c9f](https://github.com/rezozero/site-weight/commit/d0a4c9f0d595e9a586489bf99e5c121e66a2645a))
-  [**breaking**]write each run to reports/<date>_<journey>/ ([#10](https://github.com/rezozero/site-weight/issues/10)) - ([dc569a7](https://github.com/rezozero/site-weight/commit/dc569a7d5029449410652f7cd48ed1d39b5d09eb))
- add CLI options, a configurable settle pause and a CI smoke run ([#8](https://github.com/rezozero/site-weight/issues/8)) - ([918063a](https://github.com/rezozero/site-weight/commit/918063a88da6a6b8e9b6e973478f4a9100de1d22))
- report failed steps and bound each step with a timeout ([#7](https://github.com/rezozero/site-weight/issues/7)) - ([165d616](https://github.com/rezozero/site-weight/commit/165d616043edcbbfa8091431b8fa507ba3dc7f00))

### Testing

- cover invalid configs, failed actions and step timeouts in the smoke run - ([3384ea3](https://github.com/rezozero/site-weight/commit/3384ea3de03cfe63edc8171781075d88eb752e8b))

## [1.0.0] - 2026-02-23

### Features

- update package.json with scoped name and repository details, change license to MIT - ([3263d6f](https://github.com/rezozero/site-weight/commit/3263d6f8e1aeac1b5a9267aa6e9990ba1dd867e9))
- update module for npm publication - ([645d33b](https://github.com/rezozero/site-weight/commit/645d33b5e35ea43c113345b8e5c17213f8d5ad18))
- enhance writeReport function to include decompressed delta and averages in CSV output - ([062b883](https://github.com/rezozero/site-weight/commit/062b8832e48f4bbc8b8d1926748624694985903f))
- enhance reporting with EcoIndex metrics and update documentation - ([6332680](https://github.com/rezozero/site-weight/commit/6332680cce0b5a5bda96fd94142980998f93cbfb))

<!-- generated by git-cliff -->

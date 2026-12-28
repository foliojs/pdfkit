# Contributing to pdfkit

## Table of Contents

- [Contributing to pdfkit](#contributing-to-pdfkit)
  - [Table of Contents](#table-of-contents)
  - [Code Organization](#code-organization)
  - [Setting Up the project locally](#setting-up-the-project-locally)
  - [Running and writing tests](#running-and-writing-tests)
  - [Documentation](#documentation)
  - [Submitting a Pull Request](#submitting-a-pull-request)


## Code Organization

pdfkit is organized in the following folders:

- `lib`: The actual source code.
- `js`: The built / distributable code.
- `docs`: Code and artifacts to generate documentation.
- `examples`: Node and browser demos.
- `tests/unit`: Tests behavior of specific classes / methods.
- `tests/visual`: Compare the pdf output against a reference.


## Setting Up the project locally

To install the project you need to have [Node.js](https://nodejs.org/) and [`yarn`](https://yarnpkg.com/getting-started) installed on your system.

1.  [Fork](https://help.github.com/articles/fork-a-repo/) the project, clone your fork:

    ```
    # Clone your fork
    git clone https://github.com/<your-username>/pdfkit.git

    # Navigate to the newly cloned directory
    cd pdfkit
    ```

2.  `yarn install` to install dependencies
3.  `yarn build` to build the library
4.  `yarn playground:dev` to run the browser demo (check examples/playground)
5.  `cd examples` and run each of the examples using `node <example-name>.js`
    
> Tip: Keep your `master` branch pointing at the original repository and make
> pull requests from branches on your fork. To do this, run:
>
> ```
> git remote add upstream https://github.com/foliojs/pdfkit.git
> git fetch upstream
> git branch --set-upstream-to=upstream/master master
> ```
>
> This will add the original repository as a "remote" called "upstream,"
> then fetch the git information from that remote, then set your local `master`
> branch to use the upstream master branch whenever you run `git pull`.
> Then you can make all of your pull request branches based on this `master`
> branch. Whenever you want to update your version of `master`, do a regular
> `git pull`.

## Running and writing tests

Tests are run using [Vitest](https://vitest.dev/) and are categorized as unit and visual tests. 

Unit tests check behavior of specific classes / methods isolatedly. It is the preferred type of test.

Visual tests check the pdf image screenshot against a reference stored as snapshots. New visual tests should be added sparingly.


Test commands
* `yarn test`: Run all tests
* `yarn test:unit`: Run unit tests
* `yarn test:visual`: Run visual tests

To write new tests, look for the *.spec.js files at `test/unit` and `test/visual` as examples

> Visual tests should use an embedded font, instead of system fonts, to ensure uniform rendering between different environments

Code style commands

* `yarn lint`: Check code style using eslint
* `yarn format`: Format code using prettier

## Documentation

The PDFKit guide / developer documentation can be found in the `docs` subdirectory. Its `README.md` contains instructions on how to generate it.

## Submitting a Pull Request

Please go through existing issues and pull requests to check if somebody else is already working on it.

Also, make sure to run the tests and lint the code before you commit your changes.

All PRs must contain:
 
 - A pdfkit script demonstrating the affected behavior. A shareable link generated at https://pdfkit.org/examples/playground/dist/index.html is preferred.
 - If is a specification compliance change, include a reference to the relevant specification AND the message of the validator (verapdf or other)
 - Tests, preferably unit tests. The exemption is for documentation or dependency only changes
 - A CHANGELOG entry, with a short summary of the changes. Just the "what", not the "why" or "how". Point to issue(s) if applicable.
 - Updated documentation, if necessary


IMPORTANT: PR with smaller / single focused code changes is most likely to be accepted. Large changes crossing multiple files, changing interfaces, even private ones, are less likely to be accepted without thorough discussion.


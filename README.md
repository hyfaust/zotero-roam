# Roam

[![zotero target version](https://img.shields.io/badge/Zotero-7-green?style=flat-square&logo=zotero&logoColor=CC2936)](https://www.zotero.org)

Roam is a Zotero plugin built from the [`windingwind/zotero-plugin-template`](https://github.com/windingwind/zotero-plugin-template)
project.

It provides two random navigation tools:

- open a random item from the current collection, or from the current library
  when no collection is selected;
- jump to a random page in the active PDF reader.

## Install

1. Download the latest release XPI from GitHub Releases.
2. Install it in Zotero using **Tools → Add-ons → Install Add-on From File**.

## Usage

- **Roam** button in the library toolbar: open a random item from the current
  search results, or from the current collection/library if no search filter is
  active.
- **Roam: Open Random Item** in the Tools menu: open a random item.
- **Roam: Random Page** in the Tools menu: jump to a random page in the active
  PDF reader.
- **Random Page** button in the reader toolbar: jump to a random page.

## Development

1. Install dependencies with `npm install`.
2. Set your Zotero binary path in `.env`.
3. Run `npm start` for hot reload development.

## Build

Run `npm run build` to generate the XPI package in `.scaffold/build/`.

## Release

Releases are published as GitHub release assets. The XPI built by `npm run build` can be uploaded directly.

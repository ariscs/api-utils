---
title: Glossary
description: The domain language of ApiUtilsCli — Method, Environment, Configuration, Header, Detail, and friends.
---

This page mirrors the root `GLOSSARY.md` in the repository, which is the
source of truth. Definitions are implementation-free; implementation details
live on the [reference pages](../../reference/cli/). When a term here conflicts
with a synonym you have seen elsewhere (including CLI prompt wording), this
glossary wins.

## Language

**ApiUtilsCli**:
The command-line application that performs authenticated API calls against one **Environment** at a time.
_Avoid_: Effect API CLI, effect-api-cli, effect-scripts

**Method**:
The operation **ApiUtilsCli** performs in one invocation, selected as GET, POST, PUT, POST_DETAIL_TABLE, DELETE_ALL, or DELETE_BY_ID.
_Avoid_: HTTP method, action, operation

**API client**:
The module that conducts all HTTP conversations with one **Environment**, including authentication.
_Avoid_: http utils, HTTP operations module

**Environment**:
A target deployment of the integration API, selected by its region code (CA, US, EU).
_Avoid_: env, target

**Configuration**:
The validated settings for one **Environment**: base URL, auth path, API path, and key.
_Avoid_: env file, raw env values

**Header**:
A parent record in the header table that a **Detail** can reference.
_Avoid_: master record, header table api

**Detail**:
A child record created in the detail table that references one **Header** through its **Header reference field**.
_Avoid_: detail row, child record

**Match mapping**:
A pairing of one **Detail** field with the corresponding **Header** field whose equal values identify the **Header** a **Detail** references.
_Avoid_: match fields, sort fields, join fields

**Header reference field**:
The field on a **Detail** that holds the referenced **Header**'s id.
_Avoid_: key field

**Miss report**:
The file `POST_DETAIL_TABLE` writes listing every **Detail** it could not resolve to a **Header**, with the reason it was not posted.
_Avoid_: failure file, misses file

## Where the wording diverges

- The interactive Method selection is labelled `🧭 HTTP method:` — the prompt
  uses a term the glossary says to avoid. The docs use **Method** throughout.
- The selection list renders `DELETE-ALL` (hyphen) while the flag value is
  `DELETE_ALL` (underscore). Use the underscore form with `--method`.
- The `--method` flag's own help text says "Action to run …". Same story:
  help text is the code's wording; **Method** is the docs' wording.

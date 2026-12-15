# Effect API CLI

A command-line tool for authenticated API calls against one target **Environment** at a time.

## Language

**API client**:
The module that conducts all HTTP conversations with one **Environment**, including authentication.
_Avoid_: http utils, HTTP operations module

**Environment**:
A target deployment of the integration API, selected by its region code (CA, US, EU).
_Avoid_: env, target

**Configuration**:
The validated settings for one **Environment**: base URL, auth path, API path, and key.
_Avoid_: env file, raw env values

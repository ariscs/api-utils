the header table response looks like this:

[
{
"xregccrhMajrCode": "ENGL",
"xregccrhProgram": "AS_ENGL_MA",
"xregccrhChangeFirstMajr": "N",
"xregccrhAddSecondMajr": "N",
"xregccrhChangeSecondMajr": "N",
"xregccrhDeleteSecondMajr": "N",
"xregccrhAddMinr": "N",
"xregccrhChangeMinr": "N",
"xregccrhDeleteMinr": "N",
"xregccrhAddConc": "Y",
"xregccrhChangeConc": "N",
"xregccrhDeleteConc": "N",
"xregccrhRequireConc": "Y",
"id": "57d5ba69-f5b3-4d13-a3b0-ec704b8cbf9c"
},
...
]

the detail body looks like body.json

for the first row the user selects the mapping xregccrdMajrCode = xregccrhMajrCode and xregccrdProgram = xregccrhProgram

then the header table api is called with ?criteria={"xregccrhMajrCode":"ENGL","xregccrhProgram":"AS_ENGL_MA"}

then if a single record found we grab the header "id" and put it in xregccrdHeaderId

then the post is done to the detail api

if any detail is missed put it in a report log file with all mismatches

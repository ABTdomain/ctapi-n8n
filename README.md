# n8n-nodes-ctapi

Certificate Transparency in your [n8n](https://n8n.io/) workflows. Ask which live TLS certificates a hostname has, who issued them and when they expire, or which certificate sits behind a SHA-256 fingerprint.

This is the official n8n node for the [CTapi.io](https://ctapi.io) API. CT is short for Certificate Transparency, the public record of issued TLS certificates.

**AI Agent ready**: an n8n AI Agent can use the node as a tool and fill in the hostname itself.

## Install

1. In n8n, open **Settings → Community Nodes** and click **Install**.
2. Enter `n8n-nodes-ctapi`, accept the community node notice and confirm.
3. Search for **CTapi** in the node panel of any workflow.

Details are in the [n8n community nodes guide](https://docs.n8n.io/integrations/community-nodes/installation-and-management/).

## Connect

Create a free account on [ctapi.io](https://ctapi.io) and copy your key from the member area. The API is included in every account. In n8n, create a **CTapi API** credential and paste the key. Testing the credential uses none of your queries.

## Operations

| Resource | Operation | What you get |
|---|---|---|
| Certificate | Get by Hostname | The live certificates of one exact hostname |
| Certificate | Get by Fingerprint | The certificate behind a SHA-256 fingerprint |
| Account | Get Usage | Your plan, your limits and what is left |
| Index | Get Status | The size of the index and when it was last updated |

**Get by Hostname** can be filtered by issuer, certificate type (DV, OV, EV) and log date. Turn on **Return All** to fetch every page; each page of up to 100 certificates counts as one query.

Each certificate is one n8n item with `domain`, `issuer`, `cert_type`, `issue_time`, `not_after`, `log_time`, `fingerprint`, `san_list` (every name on the certificate, separated by `|`) and `reg_domain`.

Results are live certificates: those that have not expired and are in service today.

## Workflow ideas

- **Certificate expiry alert**: Schedule Trigger (daily) → CTapi (Get by Hostname) → Filter (`not_after` within 14 days) → Slack.
- **Unexpected issuer alert**: Schedule Trigger (daily) → CTapi (Get by Hostname) → Filter (`issuer` is not one you use) → Email.
- **Certificate inventory**: Google Sheets (your hostnames) → CTapi (Get by Hostname, Return All) → Google Sheets.

## Built in

- **Pacing**: requests go out at the one per second the API takes, and a short `Retry-After` is waited out for you.
- **Many hostnames at once**: the node runs once for every incoming item, and each result stays linked to the item it came from.

## Links

- [API documentation](https://ctapi.io/docs)
- [Plans and allowances](https://ctapi.io/pricing)
- [Node.js library](https://github.com/ABTdomain/ctapi-js)
- [Python library](https://github.com/ABTdomain/ctapi-py)
- [MCP server for AI assistants](https://github.com/ABTdomain/ctapi-mcp)

## License

[MIT](LICENSE.md)

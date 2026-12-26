const { test } = require('node:test');
const assert = require('node:assert/strict');
const { CTapi } = require('../dist/nodes/CTapi/CTapi.node.js');

const FP = 'ab'.repeat(32);
const node = { id: '1', name: 'CTapi', type: 'ctapi', typeVersion: 1, position: [0, 0], parameters: {} };
const ok = (body, headers = {}) => ({ statusCode: 200, headers, body: { status: 'ok', ...body } });

function run(params, replies, { items = [{ json: {} }], continueOnFail = false } = {}) {
	const calls = [];
	const context = {
		getInputData: () => items,
		getNode: () => node,
		continueOnFail: () => continueOnFail,
		getNodeParameter: (name, i, fallback) => (Array.isArray(params) ? params[i] : params)[name] ?? fallback,
		helpers: {
			httpRequestWithAuthentication: async (credential, options) => {
				calls.push({ credential, at: Date.now(), ...options });
				return replies.shift();
			},
		},
	};
	return new CTapi().execute.call(context).then(
		([out]) => ({ out, calls }),
		(error) => ({ error, calls }),
	);
}
const host = { resource: 'certificate', operation: 'getByHostname', domain: ' www.example.com ', returnAll: true };

test('follows the cursor through an empty page, one second apart', { concurrency: true }, async () => {
	const { out, calls } = await run(host, [
		ok({ data: [{ issuer: 'R11' }], next_cursor: 'a' }),
		ok({ data: [], next_cursor: 'b' }),
		ok({ data: [{ issuer: 'WE1' }] }),
	]);
	assert.deepEqual(out.map((r) => r.json.issuer), ['R11', 'WE1']);
	assert.deepEqual(calls.map((c) => c.qs.cursor), [undefined, 'a', 'b']);
	assert.ok(calls[2].at - calls[0].at >= 1950);
	assert.equal(calls[0].qs.domain, 'www.example.com');
	assert.equal(calls[0].credential, 'ctapiApi');
	assert.equal(calls[0].disableFollowRedirect, true);
});

test('stops at the limit and sends filters as calendar days', async () => {
	const filters = { issuer: 'R11', cert_type: 'DV', after: '2026-12-01T00:00:00', before: { toISO: () => '2026-12-20T10:00:00.000+01:00' } };
	const { out, calls } = await run({ ...host, returnAll: false, limit: 2, filters }, [
		ok({ data: [{}, {}], next_cursor: 'more' }),
	]);
	assert.equal(out.length, 2);
	assert.equal(calls.length, 1);
	assert.deepEqual(calls[0].qs, { domain: 'www.example.com', cert_type: 'DV', issuer: 'R11', after: '2026-12-01', before: '2026-12-20', limit: 2 });
});

test('fingerprint: checked before any request, colons accepted', async () => {
	const params = { resource: 'certificate', operation: 'getByFingerprint', returnAll: true };
	const bad = await run({ ...params, fingerprint: 'abc' }, []);
	assert.match(bad.error.message, /64 hex/);
	assert.equal(bad.calls.length, 0);
	const good = await run({ ...params, fingerprint: FP.match(/../g).join(':') }, [ok({ data: [{ domain: 'a' }] })]);
	assert.equal(good.out[0].json.domain, 'a');
});

test('waits out Retry-After, and gives the API message when the wait is long', async () => {
	const busy = (s) => ({ statusCode: 429, headers: { 'retry-after': s }, body: { status: 'error', error: 'Over the limit' } });
	const short = await run(host, [busy('1'), ok({ data: [{}] })]);
	assert.equal(short.out.length, 1);
	const long = await run(host, [busy('3000')]);
	assert.equal(long.calls.length, 1);
	assert.match(`${long.error.message} ${long.error.description}`, /Over the limit/);
});

test('a failed item does not stop the others with Continue On Fail', async () => {
	const { out } = await run(
		[host, host],
		[{ statusCode: 400, headers: {}, body: { status: 'error', message: 'Bad hostname' } }, ok({ data: [{ issuer: 'R11' }] })],
		{ items: [{ json: {} }, { json: {} }], continueOnFail: true },
	);
	assert.match(out[0].json.error, /Bad hostname/);
	assert.deepEqual(out.map((r) => r.pairedItem.item), [0, 1]);
});

test('account and index return one item', async () => {
	const me = await run({ resource: 'account', operation: 'getUsage' }, [ok({ data: { plan: 'member' } })]);
	assert.deepEqual([me.out[0].json.plan, me.calls[0].url], ['member', '/v1/me']);
	const stats = await run({ resource: 'index', operation: 'getStatus' }, [ok({ data: { live_rows: 5 } })]);
	assert.deepEqual([stats.out[0].json.live_rows, stats.calls[0].url], [5, '/v1/stats']);
});

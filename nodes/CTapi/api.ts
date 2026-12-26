import type { IDataObject, IExecuteFunctions, IHttpRequestOptions, JsonObject } from 'n8n-workflow';
import { NodeApiError, sleep } from 'n8n-workflow';

const BASE_URL = 'https://api.ctapi.io';
const PAGE_SIZE = 100;
const MIN_INTERVAL_MS = 1000;
const MAX_RETRIES = 2;
const LONGEST_WAIT_SECONDS = 60;

interface ApiResponse {
	statusCode: number;
	headers: IDataObject;
	body: unknown;
}

function retryAfterSeconds(headers: IDataObject): number | null {
	const raw = headers?.['retry-after'];
	if (raw === undefined || raw === null || raw === '') return null;
	const seconds = Number(raw);
	if (Number.isFinite(seconds)) return Math.max(0, seconds);
	const date = Date.parse(String(raw));
	return Number.isNaN(date) ? null : Math.max(0, (date - Date.now()) / 1000);
}

/** Sends requests one second apart, the rate the API takes, for one run of the node. */
export class CTapiClient {
	private nextSlot = 0;

	constructor(private readonly context: IExecuteFunctions) {}

	async get(path: string, query: IDataObject, itemIndex: number): Promise<IDataObject> {
		const options: IHttpRequestOptions = {
			method: 'GET',
			baseURL: BASE_URL,
			url: path,
			qs: query,
			headers: { Accept: 'application/json' },
			json: true,
			timeout: 90_000,
			returnFullResponse: true,
			ignoreHttpStatusErrors: true,
			// A redirect would carry the API key to another address.
			disableFollowRedirect: true,
		};

		for (let attempt = 0; ; attempt++) {
			await this.pace();
			let response: ApiResponse;
			try {
				response = (await this.context.helpers.httpRequestWithAuthentication.call(
					this.context,
					'ctapiApi',
					options,
				)) as ApiResponse;
			} catch (error) {
				throw new NodeApiError(this.context.getNode(), error as JsonObject, { itemIndex });
			}

			const body = (
				response.body && typeof response.body === 'object' ? response.body : {}
			) as IDataObject;
			const ok = response.statusCode >= 200 && response.statusCode < 300;
			if (ok && body.status === 'ok') return body;

			const wait = retryAfterSeconds(response.headers) ?? 2 ** attempt;
			const retryable = response.statusCode === 429 || response.statusCode === 503;
			if (retryable && attempt < MAX_RETRIES && wait <= LONGEST_WAIT_SECONDS) {
				await sleep(wait * 1000);
				continue;
			}

			throw new NodeApiError(this.context.getNode(), body as JsonObject, {
				itemIndex,
				httpCode: String(response.statusCode),
				message: String(
					body.message ?? body.error ?? `The API answered with status ${response.statusCode}`,
				),
			});
		}
	}

	/** Follows the cursor. A page can be short or empty while more results remain. */
	async certificates(query: IDataObject, max: number, itemIndex: number): Promise<IDataObject[]> {
		const rows: IDataObject[] = [];
		const limit = Math.min(max, PAGE_SIZE);
		let cursor: string | undefined;
		do {
			const page = await this.get('/v1/certs', { ...query, limit, ...(cursor && { cursor }) }, itemIndex);
			rows.push(...((page.data ?? []) as IDataObject[]));
			cursor = (page.next_cursor as string | undefined) || undefined;
		} while (cursor && rows.length < max);
		return rows.slice(0, max);
	}

	private async pace(): Promise<void> {
		const now = Date.now();
		const slot = Math.max(now, this.nextSlot);
		this.nextSlot = slot + MIN_INTERVAL_MS;
		if (slot > now) await sleep(slot - now);
	}
}

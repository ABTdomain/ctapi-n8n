import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import { CTapiClient } from './api';

/** Takes what the date picker or an expression gives and keeps the calendar day. */
function toDay(value: unknown): string {
	if (value instanceof Date) return value.toISOString().slice(0, 10);
	const iso = (value as { toISO?: () => string } | null)?.toISO?.();
	return (iso ?? String(value ?? '')).slice(0, 10);
}

export class CTapi implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'CTapi',
		name: 'cTapi',
		icon: 'file:ctapi.svg',
		group: ['input'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Look up live TLS certificates in the Certificate Transparency record',
		defaults: { name: 'CTapi' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'ctapiApi', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Account', value: 'account' },
					{ name: 'Certificate', value: 'certificate' },
					{ name: 'Index', value: 'index' },
				],
				default: 'certificate',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['certificate'] } },
				options: [
					{
						name: 'Get by Fingerprint',
						value: 'getByFingerprint',
						action: 'Get a certificate by fingerprint',
						description: 'Get the certificate behind a SHA-256 fingerprint, one item per hostname',
					},
					{
						name: 'Get by Hostname',
						value: 'getByHostname',
						action: 'Get the certificates of a hostname',
						description: 'Get the live certificates of one exact hostname',
					},
				],
				default: 'getByHostname',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['account'] } },
				options: [
					{
						name: 'Get Usage',
						value: 'getUsage',
						action: 'Get account usage',
						description: 'Get your plan, your limits and what is left',
					},
				],
				default: 'getUsage',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['index'] } },
				options: [
					{
						name: 'Get Status',
						value: 'getStatus',
						action: 'Get index status',
						description: 'Get the size of the index and when it was last updated',
					},
				],
				default: 'getStatus',
			},
			{
				displayName: 'Hostname',
				name: 'domain',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'www.example.com',
				description: 'The exact hostname to look up, without https://',
				displayOptions: { show: { resource: ['certificate'], operation: ['getByHostname'] } },
			},
			{
				displayName: 'Fingerprint',
				name: 'fingerprint',
				type: 'string',
				required: true,
				default: '',
				description: 'SHA-256 fingerprint of the certificate, 64 hex characters, with or without colons',
				displayOptions: { show: { resource: ['certificate'], operation: ['getByFingerprint'] } },
			},
			{
				displayName: 'Return All',
				name: 'returnAll',
				type: 'boolean',
				default: false,
				description: 'Whether to return all results or only up to a given limit',
				displayOptions: { show: { resource: ['certificate'] } },
			},
			{
				displayName: 'Limit',
				name: 'limit',
				type: 'number',
				typeOptions: { minValue: 1 },
				default: 50,
				description: 'Max number of results to return',
				displayOptions: { show: { resource: ['certificate'], returnAll: [false] } },
			},
			{
				displayName: 'Filters',
				name: 'filters',
				type: 'collection',
				placeholder: 'Add Filter',
				default: {},
				displayOptions: { show: { resource: ['certificate'], operation: ['getByHostname'] } },
				options: [
					{
						displayName: 'Certificate Type',
						name: 'cert_type',
						type: 'options',
						default: 'DV',
						description: 'Validation level of the certificate',
						options: [
							{ name: 'Domain Validated (DV)', value: 'DV' },
							{ name: 'Extended Validation (EV)', value: 'EV' },
							{ name: 'Organization Validated (OV)', value: 'OV' },
							{ name: 'Unknown', value: 'unknown' },
						],
					},
					{
						displayName: 'Issuer',
						name: 'issuer',
						type: 'string',
						default: '',
						placeholder: 'R11',
						description: 'Exact issuer name, as it appears in the results',
					},
					{
						displayName: 'Logged After',
						name: 'after',
						type: 'dateTime',
						default: '',
						description: 'Only certificates logged after this date',
					},
					{
						displayName: 'Logged Before',
						name: 'before',
						type: 'dateTime',
						default: '',
						description: 'Only certificates logged before this date',
					},
				],
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const client = new CTapiClient(this);
		const output: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				let rows: IDataObject[];

				if (resource === 'certificate') {
					const query: IDataObject = {};
					if (this.getNodeParameter('operation', i) === 'getByFingerprint') {
						const fingerprint = String(this.getNodeParameter('fingerprint', i)).trim();
						if (!/^[0-9a-f]{64}$/i.test(fingerprint.replace(/:/g, ''))) {
							throw new NodeOperationError(
								this.getNode(),
								'The fingerprint must be a SHA-256 value: 64 hex characters, with or without colons',
								{ itemIndex: i },
							);
						}
						query.fingerprint = fingerprint;
					} else {
						const domain = String(this.getNodeParameter('domain', i)).trim();
						if (!domain) {
							throw new NodeOperationError(this.getNode(), 'Enter a hostname', { itemIndex: i });
						}
						query.domain = domain;
						const filters = this.getNodeParameter('filters', i, {}) as IDataObject;
						if (filters.cert_type) query.cert_type = filters.cert_type;
						if (filters.issuer) query.issuer = filters.issuer;
						if (filters.after) query.after = toDay(filters.after);
						if (filters.before) query.before = toDay(filters.before);
					}
					const returnAll = this.getNodeParameter('returnAll', i) as boolean;
					const max = returnAll ? Infinity : (this.getNodeParameter('limit', i) as number);
					rows = await client.certificates(query, max, i);
				} else {
					const body = await client.get(resource === 'account' ? '/v1/me' : '/v1/stats', {}, i);
					rows = [(body.data ?? {}) as IDataObject];
				}

				output.push(...rows.map((json) => ({ json, pairedItem: { item: i } })));
			} catch (error) {
				if (this.continueOnFail()) {
					output.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
					continue;
				}
				// Both constructors hand back an error that is already of their own type.
				if (error instanceof NodeOperationError) {
					throw new NodeOperationError(this.getNode(), error, { itemIndex: i });
				}
				throw new NodeApiError(this.getNode(), error as JsonObject, { itemIndex: i });
			}
		}

		return [output];
	}
}

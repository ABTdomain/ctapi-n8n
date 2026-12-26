import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class CTapiApi implements ICredentialType {
	name = 'ctapiApi';

	displayName = 'CTapi API';

	icon: Icon = 'file:ctapi.svg';

	documentationUrl = 'https://ctapi.io/docs';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			placeholder: 'ct_live_xxxxxxxxxxxxxxxx',
			description: 'Your CTapi.io API key, from the member area. The API is included in every account.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				'X-API-Key': '={{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://api.ctapi.io',
			url: '/v1/me',
			method: 'GET',
		},
	};
}

// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';

// https://astro.build/config
// `base` is only for the GitHub Pages build; in dev it makes the server
// live under /api-utils/ and breaks relative links from the banner URL.
const command = process.argv.slice(2).find((arg) => !arg.startsWith('-'));
const isDev = command === 'dev';

export default defineConfig({
	site: 'https://ariscs.github.io/api-utils',
	...(isDev ? {} : { base: 'api-utils' }),
	integrations: [
		starlight({
			title: 'ApiUtilsCli',
			description:
				'Documentation for ApiUtilsCli, a command-line tool for authenticated API calls against one target Environment at a time.',
			social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/ariscs/api-utils' }],
			sidebar: [
				{
					label: 'Start here',
					items: [
						{ label: 'Getting started', slug: 'start-here/getting-started' },
						{ label: 'Configuration', slug: 'start-here/configuration' },
					],
				},
				{
					label: 'Guides',
					items: [
						{ label: 'GET — Retrieve data', slug: 'guides/get' },
						{ label: 'POST — Send data', slug: 'guides/post' },
						{ label: 'PUT — Update data', slug: 'guides/put' },
						{ label: 'POST_DETAIL_TABLE — Post details with header references', slug: 'guides/post-detail-table' },
						{ label: 'DELETE_BY_ID — Delete one record', slug: 'guides/delete-by-id' },
						{ label: 'DELETE_ALL — Delete every record', slug: 'guides/delete-all' },
					],
				},
				{
					label: 'Reference',
					items: [
						{ label: 'CLI flags', slug: 'reference/cli' },
						{ label: 'Match mappings', slug: 'reference/match-mappings' },
						{ label: 'Output and errors', slug: 'reference/output-and-errors' },
						{ label: 'How it works', slug: 'reference/how-it-works' },
					],
				},
				{
					label: 'Concepts',
					items: [
						{ label: 'Glossary', slug: 'concepts/glossary' },
						{ label: 'Troubleshooting and known limitations', slug: 'concepts/troubleshooting' },
					],
				},
			],
			// Theme & visual overrides (Q3–Q21)
			customCss: ['./src/styles/custom.css'],
			logo: {
				light: './src/assets/logo-light.svg',
				dark: './src/assets/logo-dark.svg',
			},
			favicon: '/assets/logo-dark.svg',
		}),
	],
});

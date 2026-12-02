import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
	plugins: [
		tailwindcss(),
		sveltekit(),
		VitePWA({
			registerType: 'autoUpdate',
			workbox: {
				globPatterns: ['**/*.{js,css,html,ico,png,svg,webp,woff2,webmanifest}'],
				maximumFileSizeToCacheInBytes: 3000000
			},
			manifest: {
				name: 'Neko Dompet',
				short_name: 'NekoDompet',
				description: 'Finance tracker mingguan bertema kucing Ghibli-inspired',
				theme_color: '#F8F0E0',
				background_color: '#F8F0E0',
				display: 'standalone',
				icons: [
					{
						src: '/pwa-192x192.png',
						sizes: '192x192',
						type: 'image/png'
					},
					{
						src: '/pwa-512x512.png',
						sizes: '512x512',
						type: 'image/png'
					}
				],
				share_target: {
					action: '/',
					method: 'GET',
					params: {
						title: 'title',
						text: 'text',
						url: 'url'
					}
				}
			}
		})
	],
	build: {
		target: 'esnext',
		cssMinify: 'esbuild',
		chunkSizeWarningLimit: 600,
		rollupOptions: {
			output: {
				manualChunks(id) {
					if (id.includes('node_modules')) {
						if (id.includes('d3-scale') || id.includes('d3-shape')) {
							return 'vendor-d3';
						}
					}
				}
			}
		}
	}
});

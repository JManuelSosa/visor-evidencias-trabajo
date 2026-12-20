import { defineConfig, loadEnv } from 'vite';
import laravel from 'laravel-vite-plugin';
import { bunny } from 'laravel-vite-plugin/fonts';
import tailwindcss from '@tailwindcss/vite';
import vue from '@vitejs/plugin-vue';
import path from 'path';

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd(), '');
    const devHost = env.DEV_SERVER_HOST;

    return {
        plugins: [
            laravel({
                input: ['resources/css/app.css', 'resources/js/app.ts'],
                refresh: true,
                fonts: [
                    bunny('Instrument Sans', {
                        weights: [400, 500, 600],
                    }),
                ],
            }),
            vue({
                template: {
                    transformAssetUrls: {
                        base: null,
                        includeAbsolute:false,
                    },
                },
            }),
            tailwindcss(),
        ],
        optimizeDeps: {
            exclude: ['@jsquash/webp', '@jsquash/resize'],
        },
        worker: {
            format: 'es'
        },
        resolve: {
            alias: {
                '@': path.resolve(__dirname, './resources/js')
            }
        },
        server: {
            ...(devHost ? {
                host:devHost,
                hmr: {
                    host:devHost
                }
            }: {}),
            watch: {
                ignored: ['**/storage/framework/views/**'],
            },
        },
    }
});

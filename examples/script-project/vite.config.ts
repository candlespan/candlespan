import { defineConfig } from 'vite';
import { scriptPreview } from './tools/preview-server.ts';

export default defineConfig({ plugins: [scriptPreview()] });

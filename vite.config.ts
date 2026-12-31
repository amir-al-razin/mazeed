import { defineConfig } from 'vite';

// GitHub Pages serves the site from /mazeed/. Development stays at the root.
export default defineConfig(({ command, isPreview }) => ({ base: command === 'build' || isPreview ? '/mazeed/' : '/' }));

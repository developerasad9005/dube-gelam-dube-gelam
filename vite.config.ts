import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

const EMBEDDED_PUBLIC_ASSETS: Array<{publicUrl: string; mime: string}> = [
  {
    publicUrl: '/assets/aistudio/character_7ab00e85.png',
    mime: 'image/png',
  },
  {
    publicUrl: '/assets/aistudio/__________________________4a4dc67b.wav',
    mime: 'audio/wav',
  },
  {
    publicUrl: '/assets/aistudio/_____________e59555d3.wav',
    mime: 'audio/wav',
  },
  {
    publicUrl: '/assets/aistudio/____________76603d95.wav',
    mime: 'audio/wav',
  },
];

function escapeInlineScript(js: string): string {
  return js.replace(/<\/script/gi, '<\\/script');
}

function escapeInlineStyle(css: string): string {
  return css.replace(/<\/style/gi, '<\\/style');
}

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      // Packages the entire game (CSS, JS, Base64 character PNG, and 3 Base64 WAV voice clips)
      // into a self-contained single-file dist/index.html & netlify-drop/index.html.
      {
        name: 'netlify-single-file-bundle',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const indexPath = path.join(distDir, 'index.html');
          if (!fs.existsSync(indexPath)) {
            return;
          }

          let html = fs.readFileSync(indexPath, 'utf8');

          // Inline bundled stylesheets
          html = html.replace(
            /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*>/gi,
            (fullTag, href: string) => {
              const relPath = href.replace(/^\//, '');
              const cssPath = path.join(distDir, relPath);
              if (!fs.existsSync(cssPath)) return fullTag;
              const css = fs.readFileSync(cssPath, 'utf8');
              return `<style>${escapeInlineStyle(css)}</style>`;
            }
          );

          // Collect bundled module scripts, embed Base64 assets, and inline before </body>
          const inlineScripts: string[] = [];
          html = html.replace(
            /<script\b[^>]*type=["']module["'][^>]*src=["']([^"']+)["'][^>]*>\s*<\/script>/gi,
            (fullTag, src: string) => {
              const relPath = src.replace(/^\//, '');
              const jsPath = path.join(distDir, relPath);
              if (!fs.existsSync(jsPath)) return fullTag;
              let js = fs.readFileSync(jsPath, 'utf8');

              for (const asset of EMBEDDED_PUBLIC_ASSETS) {
                const diskPath = path.resolve(
                  __dirname,
                  'public',
                  asset.publicUrl.replace(/^\//, '')
                );
                if (fs.existsSync(diskPath)) {
                  const b64 = fs.readFileSync(diskPath).toString('base64');
                  const dataUri = `data:${asset.mime};base64,${b64}`;
                  js = js.split(asset.publicUrl).join(dataUri);
                }
              }

              inlineScripts.push(`<script type="module">${escapeInlineScript(js)}</script>`);
              return '';
            }
          );

          // Remove redundant modulepreload links if any
          html = html.replace(/<link\b[^>]*rel=["']modulepreload["'][^>]*>/gi, '');

          if (inlineScripts.length > 0) {
            const scriptBlock = inlineScripts.join('\n    ');
            if (html.includes('</body>')) {
              html = html.replace('</body>', () => `    ${scriptBlock}\n  </body>`);
            } else {
              html += `\n${scriptBlock}`;
            }
          }

          fs.writeFileSync(indexPath, html, 'utf8');

          // Clean external dist/assets so dist/ is a pure single-file Netlify Drop folder
          const distAssetsDir = path.join(distDir, 'assets');
          if (fs.existsSync(distAssetsDir)) {
            fs.rmSync(distAssetsDir, {recursive: true, force: true});
          }

          // Save an easy-to-grab copy under netlify-drop/index.html
          const netlifyDropDir = path.resolve(__dirname, 'netlify-drop');
          fs.mkdirSync(netlifyDropDir, {recursive: true});
          fs.writeFileSync(path.join(netlifyDropDir, 'index.html'), html, 'utf8');
        },
      },
    ],
    build: {
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});

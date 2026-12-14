/// <reference path="../../@types/missing/index.d.ts" />
import MarkdownIt from 'markdown-it';
import mk from '@iktakahiro/markdown-it-katex';

/**
 * Convert markdown content to html but handle katex.
 */
export function convertMd(markdown: string): string {
  const md = new MarkdownIt({ html: false });
  md.use(mk, { trust: false, maxExpand: 1000, maxSize: 20, strict: 'error' });
  return md.render(markdown);
}

export function convert(markdown: string, title?: string, description?: string): string {
  const content = convertMd(markdown);
  return template(content, title, description);
}

// See https://github.com/iktakahiro/markdown-it-katex for <link> tag for katex etc.

function template(
  content: string,
  title: string = 'Converted',
  description: string = 'Put your description here'
) {
  const appPath = '/src/index.tsx'; // TODO: hard coded for jsed-ui
  const stylePath = '/src/index.css'; // TODO: hard coded for jsed-ui
  return `<!doctype html>
<html lang="en">

<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0" />
  <meta name="Description" content="${escapeMetadata(description)}">
  <base href="/">

  <style></style>
  <link rel="stylesheet" href="${stylePath}" />
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.11.1/katex.min.css">
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/github-markdown-css/4.0.0/github-markdown.min.css"/>
  <title>${escapeMetadata(title)}</title>
</head>

<body>
  ${content}
  <div id="jsed-app-root"></div>
  <script type="module" src="${appPath}"></script>
</body>

</html>`;
}

/** Escape both text and quoted attribute contexts in the export template. */
function escapeMetadata(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
      })[char]!
  );
}

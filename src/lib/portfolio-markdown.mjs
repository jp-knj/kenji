/** Keep existing article fragment URLs and external-link behavior. */
export function portfolioMarkdown() {
  let heading = 0;
  return {
    name: 'portfolio-markdown',
    element: {
      filter: ['h2', 'h3', 'a'],
      visit(node, ctx) {
        if (node.tagName === 'h2' || node.tagName === 'h3') {
          ctx.setProperty(node, 'id', `section-${++heading}`);
        }
        if (node.tagName === 'a' && /^https?:/.test(String(node.properties?.href))) {
          ctx.setProperty(node, 'target', '_blank');
          ctx.setProperty(node, 'rel', 'noopener noreferrer');
          ctx.appendChild(node, {
            type: 'element', tagName: 'span',
            properties: { className: ['external-link-icon'], ariaHidden: 'true' },
            children: [{ type: 'text', value: '↗' }],
          });
        }
      },
    },
  };
}

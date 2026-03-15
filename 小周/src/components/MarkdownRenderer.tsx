import React from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Mermaid } from './Mermaid';
import { InteractiveMindmap } from './InteractiveMindmap';

function mermaidToMarkmap(mermaidStr: string): string | null {
  const lines = mermaidStr.split('\n');
  if (!lines[0].trim().startsWith('mindmap')) {
    return null;
  }

  let markdown = '';
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;

    const indentMatch = line.match(/^\s*/);
    const indent = indentMatch ? indentMatch[0].length : 0;
    
    let text = line.trim();
    
    // Remove Mermaid node shapes e.g. id((Text)), id[Text]
    const shapeRegex = /^[a-zA-Z0-9_]*\s*([\[\(\{\>]+)(.*?)([\]\)\}\]]+)$/;
    const match = text.match(shapeRegex);
    if (match) {
      text = match[2].trim();
    }

    // Handle icons
    if (text.startsWith('::icon')) continue;
    
    // Handle line breaks
    text = text.replace(/<br\s*\/?>/g, ' ');

    markdown += `${' '.repeat(indent)}- ${text}\n`;
  }

  return markdown;
}

interface MarkdownRendererProps {
  content: string;
}

export function MarkdownRenderer({ content }: MarkdownRendererProps) {
  return (
    <div className="prose prose-slate max-w-none dark:prose-invert prose-headings:font-semibold prose-a:text-blue-600">
      <Markdown 
        remarkPlugins={[remarkGfm]}
        components={{
          code({node, inline, className, children, ...props}: any) {
            const match = /language-(\w+)/.exec(className || '');
            if (!inline && match && match[1] === 'mermaid') {
              const chart = String(children).replace(/\n$/, '');
              const markmapStr = mermaidToMarkmap(chart);
              
              if (markmapStr) {
                return <InteractiveMindmap markdown={markmapStr} />;
              }
              
              return <Mermaid chart={chart} />;
            }
            return <code className={className} {...props}>{children}</code>;
          }
        }}
      >
        {content}
      </Markdown>
    </div>
  );
}

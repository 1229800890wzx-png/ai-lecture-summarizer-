import React, { useEffect, useRef } from 'react';
import { Transformer } from 'markmap-lib';
import { Markmap } from 'markmap-view';
import { Toolbar } from 'markmap-toolbar';
import 'markmap-toolbar/dist/style.css';

interface InteractiveMindmapProps {
  markdown: string;
}

const transformer = new Transformer();

export function InteractiveMindmap({ markdown }: InteractiveMindmapProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const mmRef = useRef<Markmap>();
  const toolbarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (svgRef.current && !mmRef.current) {
      mmRef.current = Markmap.create(svgRef.current, {
        autoFit: true,
        fitRatio: 0.95,
        duration: 500,
      });
    }
  }, []);

  useEffect(() => {
    if (mmRef.current) {
      try {
        const { root } = transformer.transform(markdown);
        mmRef.current.setData(root);
        mmRef.current.fit();
      } catch (e) {
        console.error("Markmap render error:", e);
      }
    }
  }, [markdown]);

  useEffect(() => {
    if (mmRef.current && toolbarRef.current && toolbarRef.current.children.length === 0) {
      const toolbar = new Toolbar();
      toolbar.attach(mmRef.current);
      toolbarRef.current.appendChild(toolbar.render());
    }
  }, []);

  return (
    <div className="relative w-full h-[500px] border border-gray-200 rounded-xl bg-white overflow-hidden my-6 shadow-sm">
      <svg ref={svgRef} className="w-full h-full" />
      <div 
        ref={toolbarRef} 
        className="absolute bottom-4 right-4 flex gap-1 bg-white p-1 rounded-lg shadow-md border border-gray-100"
      />
      <div className="absolute top-4 left-4 bg-white/80 backdrop-blur-sm px-3 py-1.5 rounded-md text-xs font-medium text-gray-500 shadow-sm border border-gray-100 pointer-events-none">
        💡 提示：支持拖拽平移、滚轮缩放，点击节点可展开/折叠
      </div>
    </div>
  );
}

import React, { useEffect, useRef, useState } from 'react';
import mermaid from 'mermaid';
import { TransformWrapper, TransformComponent } from 'react-zoom-pan-pinch';
import { ZoomIn, ZoomOut, Maximize, RotateCcw } from 'lucide-react';

mermaid.initialize({
  startOnLoad: false,
  theme: 'default',
  securityLevel: 'loose',
});

export function Mermaid({ chart }: { chart: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    
    const renderChart = async () => {
      if (containerRef.current) {
        try {
          setError(null);
          const id = `mermaid-${Math.random().toString(36).substring(2)}`;
          const { svg } = await mermaid.render(id, chart);
          if (isMounted && containerRef.current) {
            containerRef.current.innerHTML = svg;
          }
        } catch (e) {
          console.error('Mermaid rendering error:', e);
          if (isMounted) {
            setError('Failed to render diagram. The generated syntax might be invalid.');
          }
        }
      }
    };

    renderChart();

    return () => {
      isMounted = false;
    };
  }, [chart]);

  if (error) {
    return (
      <div className="p-4 bg-red-50 text-red-600 rounded-lg text-sm border border-red-100 my-4">
        <p className="font-semibold mb-2">Diagram Error</p>
        <p>{error}</p>
        <pre className="mt-2 text-xs overflow-x-auto bg-red-100 p-2 rounded">{chart}</pre>
      </div>
    );
  }

  return (
    <div className="relative border border-gray-200 rounded-xl bg-white overflow-hidden my-6 shadow-sm group">
      <div className="absolute top-4 left-4 z-10 bg-white/80 backdrop-blur-sm px-3 py-1.5 rounded-md text-xs font-medium text-gray-500 shadow-sm border border-gray-100 pointer-events-none">
        💡 提示：支持拖拽平移、滚轮缩放
      </div>
      <TransformWrapper
        initialScale={1}
        minScale={0.1}
        maxScale={8}
        centerOnInit={true}
        wheel={{ step: 0.1 }}
      >
        {({ zoomIn, zoomOut, resetTransform, centerView }) => (
          <>
            <div className="absolute bottom-4 right-4 z-10 flex gap-1 bg-white p-1 rounded-lg shadow-md border border-gray-100 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
              <button
                onClick={() => zoomIn()}
                className="p-1.5 text-gray-600 hover:bg-gray-100 rounded-md transition-colors"
                title="放大"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                onClick={() => zoomOut()}
                className="p-1.5 text-gray-600 hover:bg-gray-100 rounded-md transition-colors"
                title="缩小"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                onClick={() => centerView()}
                className="p-1.5 text-gray-600 hover:bg-gray-100 rounded-md transition-colors"
                title="适应屏幕"
              >
                <Maximize className="w-4 h-4" />
              </button>
              <button
                onClick={() => resetTransform()}
                className="p-1.5 text-gray-600 hover:bg-gray-100 rounded-md transition-colors"
                title="重置"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
            <TransformComponent wrapperClass="!w-full !h-[500px]" contentClass="!w-full !h-full flex items-center justify-center">
              <div ref={containerRef} className="w-full h-full flex items-center justify-center p-8" />
            </TransformComponent>
          </>
        )}
      </TransformWrapper>
    </div>
  );
}

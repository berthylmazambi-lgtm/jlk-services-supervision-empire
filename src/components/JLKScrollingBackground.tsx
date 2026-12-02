import React from 'react';

const PHRASE = 'JLK SERVICES • JLK EMPIRE UNIFIÉ • KINSHASA • DUBAÏ • ';

export const JLKScrollingBackground: React.FC = () => {
  const repeatedLine = PHRASE.repeat(6);
  const wordStyle: React.CSSProperties = {
    fontFamily: '"Editorial New", "Canela", "Cormorant Garamond", Georgia, serif',
    fontWeight: 100,
    fontSize: '120px',
    lineHeight: 1.05,
    color: 'rgba(212, 175, 55, 0.03)',
    letterSpacing: '0.06em',
    whiteSpace: 'nowrap',
    userSelect: 'none',
  };

  return (
    <div
      aria-hidden="true"
      className="no-print"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '200%',
        height: '200%',
        pointerEvents: 'none',
        zIndex: 0,
        overflow: 'hidden',
      }}
    >
      {/* Layer 1: Horizontal scrolling right */}
      <div
        className="jlk-bg-scroll-right"
        style={{
          position: 'absolute',
          top: '4%',
          left: 0,
          display: 'flex',
          width: 'max-content',
        }}
      >
        <span style={wordStyle}>{repeatedLine}</span>
        <span style={wordStyle}>{repeatedLine}</span>
      </div>

      {/* Layer 2: Horizontal scrolling left */}
      <div
        className="jlk-bg-scroll-left"
        style={{
          position: 'absolute',
          top: '30%',
          left: 0,
          display: 'flex',
          width: 'max-content',
        }}
      >
        <span style={wordStyle}>{repeatedLine}</span>
        <span style={wordStyle}>{repeatedLine}</span>
      </div>

      {/* Layer 3: Diagonal 45deg */}
      <div
        className="jlk-bg-scroll-diagonal"
        style={{
          position: 'absolute',
          top: '18%',
          left: '-15%',
          display: 'flex',
          flexDirection: 'column',
          gap: '84px',
          width: 'max-content',
        }}
      >
        <span style={wordStyle}>{repeatedLine}</span>
        <span style={wordStyle}>{repeatedLine}</span>
      </div>

      {/* Layer 4: Vertical down */}
      <div
        className="jlk-bg-scroll-down"
        style={{
          position: 'absolute',
          top: 0,
          right: '52%',
          display: 'flex',
          flexDirection: 'column',
          gap: '48px',
          writingMode: 'vertical-rl',
          textOrientation: 'mixed',
          height: 'max-content',
        }}
      >
        <span style={wordStyle}>{repeatedLine}</span>
        <span style={wordStyle}>{repeatedLine}</span>
      </div>
    </div>
  );
};

import React from 'react';
import { closeWindow, isWailsDesktop, minimizeWindow, toggleMaximizeWindow } from '../lib/platform';

export const WindowControls: React.FC = () => {
  if (!isWailsDesktop()) return null;

  return (
    <div className="window-controls" role="group" aria-label="窗口控制">
      <button
        type="button"
        className="traffic-btn traffic-min"
        onClick={() => void minimizeWindow()}
        title="最小化"
        aria-label="最小化"
      >
        <svg viewBox="0 0 12 12" aria-hidden="true">
          <path d="M2.5 6h7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </button>
      <button
        type="button"
        className="traffic-btn traffic-max"
        onClick={() => void toggleMaximizeWindow()}
        title="最大化 / 还原"
        aria-label="最大化 / 还原"
      >
        <svg viewBox="0 0 12 12" aria-hidden="true">
          <path d="M3.2 3.2h5.6v5.6H3.2z" fill="none" stroke="currentColor" strokeWidth="1.35" />
        </svg>
      </button>
      <button
        type="button"
        className="traffic-btn traffic-close"
        onClick={() => void closeWindow()}
        title="关闭"
        aria-label="关闭"
      >
        <svg viewBox="0 0 12 12" aria-hidden="true">
          <path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
};

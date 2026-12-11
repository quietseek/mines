import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { FlagIcon, MineIcon, QuestionIcon } from './Icons';
import {
  normalizeFlagColor,
  type BoardActionType,
  type BoardMode,
  type PublicGame,
} from '../lib/types';

interface BoardProps {
  game: PublicGame;
  mode: BoardMode;
  zoom: number;
  memberNames?: Map<number, string>;
  onZoomChange: (nextZoom: number) => void;
  disabled?: boolean;
  onAction: (type: BoardActionType, index: number) => void;
}

export const MIN_BOARD_ZOOM = 0.45;
export const MAX_BOARD_ZOOM = 2.5;

function clampZoom(v: number): number {
  return Math.max(MIN_BOARD_ZOOM, Math.min(MAX_BOARD_ZOOM, Number(v.toFixed(2))));
}

function colLabel(index: number): string {
  let n = index;
  let s = '';
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
}

export const Board: React.FC<BoardProps> = ({
  game,
  mode,
  zoom,
  memberNames,
  onZoomChange,
  disabled,
  onAction,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [baseCell, setBaseCell] = useState(32);
  const [isDragging, setIsDragging] = useState(false);

  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const onZoomChangeRef = useRef(onZoomChange);
  onZoomChangeRef.current = onZoomChange;

  // Touch long-press & 2-finger pinch tracking
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchStartPos = useRef<{ x: number; y: number } | null>(null);
  const longPressFired = useRef(false);
  const pinchState = useRef<{ active: boolean; startDist: number; startZoom: number }>({
    active: false,
    startDist: 0,
    startZoom: 1,
  });

  // Mouse drag-to-pan tracking
  const dragState = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, scrollLeft: 0, scrollTop: 0 });
  const suppressClickUntil = useRef(0);

  const colLabels = useMemo(
    () => Array.from({ length: game.width }, (_, i) => colLabel(i)),
    [game.width]
  );
  const rowLabels = useMemo(
    () => Array.from({ length: game.height }, (_, i) => i + 1),
    [game.height]
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const calc = () => {
      const rect = el.getBoundingClientRect();
      const isMobile = window.innerWidth <= 860;
      const chromeX = isMobile ? 58 : 80;
      const chromeY = isMobile ? 58 : 72;
      const availW = Math.max(180, rect.width - chromeX);
      const availH = Math.max(180, rect.height - chromeY);
      const gap = 2;
      const byW = Math.floor((availW - gap * (game.width - 1)) / game.width);
      const byH = Math.floor((availH - gap * (game.height - 1)) / game.height);
      const fit = Math.min(byW, byH);
      const minCell = isMobile ? (game.width <= 12 ? 22 : 24) : 18;
      const maxCell = 128;
      setBaseCell(Math.max(minCell, Math.min(maxCell, fit)));
    };
    calc();
    const ro = new ResizeObserver(calc);
    ro.observe(el);
    return () => ro.disconnect();
  }, [game.width, game.height]);

  // Non-passive wheel zoom + two-finger pinch zoom on container
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      // Trackpad pinch emits smaller deltaY with ctrlKey=true; mouse wheel emits ~100px steps
      const factor = e.ctrlKey ? -e.deltaY * 0.008 : (e.deltaY < 0 ? 0.1 : -0.1);
      const next = clampZoom(zoomRef.current + factor);
      if (next !== zoomRef.current) {
        onZoomChangeRef.current(next);
      }
    };

    const touchDist = (t1: Touch, t2: Touch) =>
      Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        if (longPressTimer.current) {
          clearTimeout(longPressTimer.current);
          longPressTimer.current = null;
        }
        pinchState.current = {
          active: true,
          startDist: touchDist(e.touches[0], e.touches[1]),
          startZoom: zoomRef.current,
        };
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (pinchState.current.active && e.touches.length === 2) {
        e.preventDefault();
        const dist = touchDist(e.touches[0], e.touches[1]);
        if (pinchState.current.startDist > 10) {
          const ratio = dist / pinchState.current.startDist;
          const next = clampZoom(pinchState.current.startZoom * ratio);
          if (next !== zoomRef.current) {
            onZoomChangeRef.current(next);
          }
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (pinchState.current.active && e.touches.length < 2) {
        pinchState.current.active = false;
        suppressClickUntil.current = Date.now() + 220;
      }
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, []);

  // Global mouse move / up listeners for smooth drag-to-pan
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      const ds = dragState.current;
      const el = containerRef.current;
      if (!ds.active || !el) return;
      const dx = e.clientX - ds.startX;
      const dy = e.clientY - ds.startY;
      if (!ds.moved && Math.hypot(dx, dy) > 6) {
        ds.moved = true;
        setIsDragging(true);
      }
      if (ds.moved) {
        el.scrollLeft = ds.scrollLeft - dx;
        el.scrollTop = ds.scrollTop - dy;
      }
    };
    const onMouseUp = () => {
      const ds = dragState.current;
      if (!ds.active) return;
      if (ds.moved) {
        suppressClickUntil.current = Date.now() + 180;
      }
      ds.active = false;
      ds.moved = false;
      setIsDragging(false);
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  const handleContainerMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    const el = containerRef.current;
    if (!el) return;
    const canScrollX = el.scrollWidth > el.clientWidth + 2;
    const canScrollY = el.scrollHeight > el.clientHeight + 2;
    if (!canScrollX && !canScrollY) return;
    dragState.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: el.scrollLeft,
      scrollTop: el.scrollTop,
    };
  };

  const cellSize = useMemo(
    () => Math.max(16, Math.min(160, Math.round(baseCell * zoom))),
    [baseCell, zoom]
  );

  const clearLongPress = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    touchStartPos.current = null;
  };

  const cycleMarkAction = (idx: number): 'flag' | 'question' => {
    const cell = game.cells[idx];
    if (!cell) return 'flag';
    if (cell.flag || cell.question) return 'question';
    return 'flag';
  };

  const handleCellTouchStart = (e: React.TouchEvent, idx: number) => {
    if (disabled || e.touches.length !== 1 || pinchState.current.active) {
      clearLongPress();
      return;
    }
    longPressFired.current = false;
    const t = e.touches[0];
    touchStartPos.current = { x: t.clientX, y: t.clientY };
    const cell = game.cells[idx];
    if (!cell || cell.open) return;
    longPressTimer.current = setTimeout(() => {
      longPressFired.current = true;
      longPressTimer.current = null;
      if (navigator.vibrate) navigator.vibrate(14);
      onAction(cycleMarkAction(idx), idx);
    }, 360);
  };

  const handleCellTouchMove = (e: React.TouchEvent) => {
    if (!touchStartPos.current || e.touches.length !== 1 || pinchState.current.active) {
      clearLongPress();
      return;
    }
    const t = e.touches[0];
    const dx = Math.abs(t.clientX - touchStartPos.current.x);
    const dy = Math.abs(t.clientY - touchStartPos.current.y);
    if (dx > 8 || dy > 8) {
      clearLongPress();
    }
  };

  const handleClick = (idx: number) => {
    if (disabled) return;
    if (Date.now() < suppressClickUntil.current) return;
    if (longPressFired.current) {
      longPressFired.current = false;
      return;
    }
    const cell = game.cells[idx];
    if (!cell) return;
    if (cell.open) {
      if ((cell.count ?? 0) > 0) onAction('chord', idx);
      return;
    }
    if (mode === 'reveal' && cell.flag) return;
    onAction(mode, idx);
  };

  const handleContextMenu = (e: React.MouseEvent, idx: number) => {
    e.preventDefault();
    if (disabled) return;
    const cell = game.cells[idx];
    if (cell && !cell.open) onAction(cycleMarkAction(idx), idx);
  };

  const handleAuxClick = (e: React.MouseEvent, idx: number) => {
    if (disabled || e.button !== 1) return;
    e.preventDefault();
    const cell = game.cells[idx];
    if (cell?.open && (cell.count ?? 0) > 0) onAction('chord', idx);
  };

  const handleKeyDown = (e: React.KeyboardEvent, idx: number) => {
    const x = idx % game.width;
    const y = Math.floor(idx / game.width);
    let next = -1;
    if (e.key === 'ArrowLeft' && x > 0) next = idx - 1;
    else if (e.key === 'ArrowRight' && x < game.width - 1) next = idx + 1;
    else if (e.key === 'ArrowUp' && y > 0) next = idx - game.width;
    else if (e.key === 'ArrowDown' && y < game.height - 1) next = idx + game.width;

    if (next >= 0) {
      e.preventDefault();
      const target = gridRef.current?.children[next] as HTMLElement | undefined;
      target?.focus();
      return;
    }
    if (disabled) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onAction('reveal', idx);
    } else if (e.key === 'f' || e.key === 'F') {
      e.preventDefault();
      onAction('flag', idx);
    } else if (e.key === 'q' || e.key === 'Q' || e.key === '?') {
      e.preventDefault();
      onAction('question', idx);
    } else if (e.key === 'x' || e.key === 'X') {
      e.preventDefault();
      onAction('chord', idx);
    }
  };

  const ended = game.status === 'won' || game.status === 'lost';
  const iconSize = Math.max(13, Math.round(cellSize * 0.56));
  const cellVar = { '--cell-size': `${cellSize}px` } as React.CSSProperties;

  return (
    <div
      ref={containerRef}
      className={`board-scroll${isDragging ? ' is-dragging' : ''}`}
      onMouseDown={handleContainerMouseDown}
    >
      <div className="board-frame" style={cellVar}>
        <div
          className="coord-cols"
          aria-hidden="true"
          style={{ gridTemplateColumns: `repeat(${game.width}, var(--cell-size))` }}
        >
          {colLabels.map((lbl) => (
            <span key={lbl} className="coord-label">
              {lbl}
            </span>
          ))}
        </div>

        <div className="board-body-row">
          <div
            className="coord-rows"
            aria-hidden="true"
            style={{ gridTemplateRows: `repeat(${game.height}, var(--cell-size))` }}
          >
            {rowLabels.map((n) => (
              <span key={n} className="coord-label">
                {n}
              </span>
            ))}
          </div>

          <div className="board-well" onContextMenu={(e) => e.preventDefault()}>
            <div
              ref={gridRef}
              className="board-grid"
              role="grid"
              aria-label="扫雷棋盘"
              style={{ gridTemplateColumns: `repeat(${game.width}, var(--cell-size))` }}
            >
              {game.cells.map((cell, idx) => {
                const isExploded = game.exploded === idx;
                const isWrongFlag = ended && cell.flag && !cell.mine;
                const isRightFlag = ended && cell.flag && Boolean(cell.mine);
                const showMine = Boolean(cell.mine && (cell.open || ended) && !isRightFlag);
                const isQuestion = Boolean(cell.question && !cell.open && !cell.flag && !showMine);
                const count = cell.open && !cell.mine ? cell.count ?? 0 : 0;
                const coord = `${colLabels[idx % game.width]}${Math.floor(idx / game.width) + 1}`;
                const flagColor = cell.flag && !cell.open && !isWrongFlag
                  ? normalizeFlagColor(cell.flagColor)
                  : undefined;
                const flagOwner = cell.flag && cell.flagBy ? memberNames?.get(cell.flagBy) : undefined;
                const questionOwner = isQuestion && cell.questionBy ? memberNames?.get(cell.questionBy) : undefined;

                let cls = 'tile ';
                if (isExploded) cls += 'open exploded';
                else if (isWrongFlag) cls += 'open wrong-flag';
                else if (isRightFlag) cls += 'closed flagged right-flag';
                else if (cell.open) cls += `open${count > 0 ? ` n${count}` : ''}`;
                else if (showMine) cls += 'open mine';
                else if (cell.flag) cls += 'closed flagged';
                else if (isQuestion) cls += 'closed questioned';
                else cls += 'closed';

                const tileTitle = flagOwner
                  ? `${coord} · ${flagOwner} 标旗`
                  : questionOwner
                  ? `${coord} · ${questionOwner} 标记疑问`
                  : isQuestion
                  ? `${coord} · 疑问`
                  : undefined;

                const tileAriaLabel = flagOwner
                  ? `${coord} ${flagOwner} 标旗`
                  : questionOwner
                  ? `${coord} ${questionOwner} 标记疑问`
                  : isQuestion
                  ? `${coord} 疑问`
                  : coord;

                return (
                  <button
                    key={idx}
                    type="button"
                    className={cls}
                    data-flag-color={flagColor}
                    title={tileTitle}
                    onClick={() => handleClick(idx)}
                    onDoubleClick={() => {
                      if (!disabled && cell.open && (cell.count ?? 0) > 0) {
                        onAction('chord', idx);
                      }
                    }}
                    onContextMenu={(e) => handleContextMenu(e, idx)}
                    onAuxClick={(e) => handleAuxClick(e, idx)}
                    onTouchStart={(e) => handleCellTouchStart(e, idx)}
                    onTouchMove={handleCellTouchMove}
                    onTouchEnd={clearLongPress}
                    onTouchCancel={clearLongPress}
                    onKeyDown={(e) => handleKeyDown(e, idx)}
                    aria-label={tileAriaLabel}
                  >
                    {showMine ? (
                      <MineIcon size={iconSize} />
                    ) : isWrongFlag ? (
                      <X size={iconSize} strokeWidth={2.6} />
                    ) : cell.flag && !cell.open ? (
                      <FlagIcon size={iconSize} />
                    ) : isQuestion ? (
                      <QuestionIcon size={iconSize} />
                    ) : count > 0 ? (
                      count
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

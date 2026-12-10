import React from 'react';
import { Copy, X } from 'lucide-react';
import { copyText } from '../lib/platform';

interface InviteModalProps {
  open: boolean;
  inviteCode: string;
  serverBaseUrl: string;
  roomCode?: string;
  onClose: () => void;
  onCopied: (label: string) => void;
}

export const InviteModal: React.FC<InviteModalProps> = ({
  open,
  inviteCode,
  serverBaseUrl,
  roomCode,
  onClose,
  onCopied,
}) => {
  if (!open) return null;

  const base = serverBaseUrl || window.location.origin;
  const regLink = `${base}/?invite=${encodeURIComponent(inviteCode)}`;
  const roomLink = roomCode
    ? `${base}/?room=${encodeURIComponent(roomCode)}&invite=${encodeURIComponent(inviteCode)}`
    : '';

  const copy = async (value: string, label: string) => {
    if (await copyText(value)) onCopied(`已复制${label}`);
  };

  return (
    <div className="backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>邀请</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
            <X size={18} />
          </button>
        </div>

        <div className="field">
          <label>邀请码</label>
          <div className="join-row">
            <input className="mono" value={inviteCode} readOnly style={{ textAlign: 'left', letterSpacing: '0.1em' }} />
            <button type="button" className="btn btn-secondary" onClick={() => copy(inviteCode, '邀请码')}>
              <Copy size={15} />
            </button>
          </div>
        </div>

        <div className="field">
          <label>注册链接</label>
          <div className="join-row">
            <input value={regLink} readOnly style={{ fontSize: 12.5, textAlign: 'left', letterSpacing: 'normal', textTransform: 'none' }} />
            <button type="button" className="btn btn-secondary" onClick={() => copy(regLink, '注册链接')}>
              <Copy size={15} />
            </button>
          </div>
        </div>

        {roomLink && (
          <div className="field" style={{ marginBottom: 0 }}>
            <label>房间链接</label>
            <div className="join-row">
              <input value={roomLink} readOnly style={{ fontSize: 12.5, textAlign: 'left', letterSpacing: 'normal', textTransform: 'none' }} />
              <button type="button" className="btn btn-primary" onClick={() => copy(roomLink, '房间链接')}>
                <Copy size={15} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

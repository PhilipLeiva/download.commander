import React, { useState } from 'react';
import { HiArrowDownTray, HiXMark } from 'react-icons/hi2';
import { useParty } from '../hooks/useParty';
import { isLink, MESSAGE_MAX, REQUEST_MAX, type PartyCommand, type RequestState, type SongRequest } from '../lib/party';
import type { Playlist } from '../lib/playlists';
import Checkbox from './Checkbox';
import { button, FIELD, ICON_BUTTON } from './ui';

const STATE: Record<RequestState, string> = {
  waiting: '',
  downloading: 'Downloading...',
  added: 'Added',
  declined: 'Declined',
  failed: 'The download failed. Try another title or link.',
};

const RequestRow: React.FC<{
  request: SongRequest;
  playlistId: string;
  send: (command: PartyCommand) => Promise<boolean>;
}> = ({ request, playlistId, send }) => {
  const [text, setText] = useState(request.text);
  const open = request.state === 'waiting' || request.state === 'failed';
  return (
    <li className="space-y-1.5 rounded-xl bg-white/[0.03] p-2">
      <p className="text-xs text-slate-400 break-words">
        <span className="text-slate-200">{request.from}</span> asked for {open ? '' : `"${request.text}" `}
        {STATE[request.state] && (
          <span className={request.state === 'failed' ? 'text-red-400' : 'text-slate-500'}>· {STATE[request.state]}</span>
        )}
      </p>
      {open && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void send({ action: 'approve', id: request.id, text, playlistId });
          }}
        >
          <input
            aria-label={`Song ${request.from} asked for`}
            value={text}
            maxLength={REQUEST_MAX}
            onChange={(e) => setText(e.target.value)}
            className={`${FIELD} min-w-0 basis-full px-3 py-1.5 text-xs sm:basis-0 sm:grow`}
          />
          <button type="submit" disabled={!playlistId || text.trim().length < 2} className={button('primary')}>
            <HiArrowDownTray className="w-3.5 h-3.5" /> {isLink(text.trim()) ? 'Download link' : 'Download first match'}
          </button>
          <button type="button" onClick={() => send({ action: 'decline', id: request.id })} className={button('quiet')}>
            Decline
          </button>
        </form>
      )}
    </li>
  );
};

interface Props {
  playlists: Playlist[];
  /** The playlist on air, where requests go unless another one is chosen. */
  livePlaylistId?: string;
  /** A request was downloaded and added to a playlist. */
  onAdded: () => void;
}

/** The host's side of the listener page: who is there, the chat, and song requests to approve. */
const ListenerRoom: React.FC<Props> = ({ playlists, livePlaylistId, onAdded }) => {
  const { status, error, send } = useParty(onAdded);
  const [line, setLine] = useState('');
  const [chosen, setChosen] = useState('');
  if (!status) return null;
  const { settings, people, guests } = status;
  const wanted = chosen || livePlaylistId;
  const playlistId = playlists.some((p) => p.id === wanted) ? wanted! : (playlists[0]?.id ?? '');
  const here = [...people, ...(guests ? [`${guests} ${guests === 1 ? 'guest' : 'guests'}`] : [])];
  const open = status.requests.filter((r) => r.state !== 'added' && r.state !== 'declined');
  const answered = status.requests.filter((r) => r.state === 'added' || r.state === 'declined').slice(-5);

  return (
    <section aria-label="Listeners" className="mt-4 space-y-3 rounded-xl bg-white/[0.03] p-3 text-left">
      <h4 className="text-xs font-semibold text-slate-200">Listeners</h4>
      <p className="text-xs text-slate-400 break-words">
        {here.length ? `On the page now: ${here.join(', ')}` : 'Nobody has the listen page open.'}
      </p>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <Checkbox label="Chat" checked={settings.chat} onChange={(chat) => send({ action: 'settings', settings: { ...settings, chat } })} />
        <Checkbox
          label="Take song requests"
          checked={settings.requests}
          onChange={(requests) => send({ action: 'settings', settings: { ...settings, requests } })}
        />
        <Checkbox
          label="Show what plays next"
          checked={settings.upNext}
          onChange={(upNext) => send({ action: 'settings', settings: { ...settings, upNext } })}
        />
      </div>

      {(settings.requests || open.length > 0) && (
        <div className="space-y-2">
          <h5 className="text-xs font-semibold text-slate-300">Requests ({open.length})</h5>
          {open.length === 0 && <p className="text-xs text-slate-500">Nothing is downloaded until you approve it here.</p>}
          {open.length > 0 && playlists.length === 0 && (
            <p className="text-xs text-slate-400">Create a playlist first; requests are added to it.</p>
          )}
          {open.length > 0 && playlists.length > 0 && (
            <label className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              Add to
              <select value={playlistId} onChange={(e) => setChosen(e.target.value)} className={`${FIELD} px-3 py-1.5 text-xs`}>
                {playlists.map((p) => (
                  <option key={p.id} value={p.id} className="bg-slate-900">
                    {p.name}
                    {p.id === livePlaylistId ? ' (on air, plays next)' : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
          {open.length + answered.length > 0 && (
            <ul aria-label="Song requests" className="space-y-1">
              {[...open, ...answered.reverse()].map((r) => (
                <RequestRow key={r.id} request={r} playlistId={playlistId} send={send} />
              ))}
            </ul>
          )}
        </div>
      )}

      {settings.chat && (
        <div className="space-y-2">
          <h5 className="text-xs font-semibold text-slate-300">Chat</h5>
          {status.messages.length > 0 && (
            <ul aria-label="Chat messages" className="max-h-60 overflow-auto rounded-xl bg-black/20 px-3 py-1">
              {status.messages.map((m) => (
                <li key={m.id} className="flex items-start justify-between gap-2 text-xs text-slate-300">
                  <span className="min-w-0 break-words py-2">
                    {m.from && <b className={m.kind === 'host' ? 'text-amber-300' : 'text-slate-100'}>{m.from} </b>}
                    {m.text}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove message: ${m.text}`}
                    title="Remove for everyone"
                    onClick={() => send({ action: 'delete', id: m.id })}
                    className={ICON_BUTTON}
                  >
                    <HiXMark className="w-4 h-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form
            className="flex gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (line.trim() && (await send({ action: 'say', text: line }))) setLine('');
            }}
          >
            <input
              aria-label="Message to listeners"
              placeholder="Say something as Host"
              value={line}
              maxLength={MESSAGE_MAX}
              onChange={(e) => setLine(e.target.value)}
              className={`${FIELD} min-w-0 grow px-3 py-1.5 text-xs`}
            />
            <button type="submit" disabled={!line.trim()} className={button('secondary')}>
              Send
            </button>
          </form>
        </div>
      )}
      {error && (
        <p role="alert" className="text-xs text-red-400">
          {error}
        </p>
      )}
    </section>
  );
};

export default ListenerRoom;

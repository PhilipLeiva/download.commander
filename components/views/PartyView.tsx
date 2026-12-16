import React, { useCallback, useEffect, useState } from 'react';
import type { LocalFiles } from '../../hooks/useLocalFiles';
import type { Player } from '../../hooks/usePlayer';
import { usePlaylists } from '../../hooks/usePlaylists';
import { useStation } from '../../hooks/useStation';
import { serverStorage } from '../../lib/playlistStore';
import { listFiles, type FileInfo, type Health } from '../../lib/runner';
import ListenerRoom from '../ListenerRoom';
import LiveStation from '../LiveStation';
import LocalLibrary from '../LocalLibrary';
import PlaylistSection from '../PlaylistSection';
import SignInForm from '../SignInForm';

interface Props {
  /** undefined while checking; null when there is no container server. */
  health: Health | null | undefined;
  reloadHealth: () => void;
  player: Player;
  localFiles: LocalFiles;
}

const NOTE = 'rounded-xl border border-slate-700 bg-slate-800/40 p-4 text-left text-sm text-slate-300';

/** Live radio, the link that shares it, and the playlists that feed it. */
const Party: React.FC<{ health: Health; player: Player }> = ({ health, player }) => {
  const playlists = usePlaylists(serverStorage);
  const station = useStation(Boolean(health.stream));
  const [files, setFiles] = useState<FileInfo[]>([]);
  const { reload } = playlists;
  useEffect(() => {
    listFiles().then(setFiles);
  }, []);
  // A request that was downloaded is a new file in a playlist, put there by the server.
  const onAdded = useCallback(() => {
    reload();
    listFiles().then(setFiles);
  }, [reload]);

  return (
    <>
      {!health.stream && <p className={NOTE}>Live radio is not set up on this server. See the README.</p>}
      <LiveStation station={station} playlists={playlists.playlists} />
      {health.stream && <ListenerRoom playlists={playlists.playlists} livePlaylistId={station.status?.playlistId} onAdded={onAdded} />}
      {playlists.available && (
        <PlaylistSection
          files={files}
          player={player}
          store={playlists}
          onGoLive={station.status ? (playlistId) => void station.send({ action: 'start', playlistId }) : undefined}
        />
      )}
    </>
  );
};

const PartyView: React.FC<Props> = ({ health, reloadHealth, player, localFiles }) => (
  <div className="view-enter">
    {health === null && (
      <>
        <p className={NOTE}>
          Live radio and listen links need the Docker container. Here you can play files from this computer and keep playlists.
        </p>
        <LocalLibrary local={localFiles} player={player} />
      </>
    )}
    {health &&
      (health.authRequired && !health.loggedIn ? (
        <SignInForm title="Sign in to use playlists and live radio" reload={reloadHealth} />
      ) : (
        <Party health={health} player={player} />
      ))}
  </div>
);

export default PartyView;

import React, { useState } from 'react';
import type { PlaylistStore } from '../hooks/usePlaylists';
import { createPlaylist, PLAYLIST_ITEMS_MAX } from '../lib/playlists';
import PlaylistNameForm from './PlaylistNameForm';
import { newId } from './PlaylistPicker';

/** After a run that produced several files: keep them together, in the order they were downloaded. */
const SaveAsPlaylist: React.FC<{ files: string[]; store: PlaylistStore }> = ({ files, store }) => {
  const [saved, setSaved] = useState('');
  if (saved)
    return (
      <p role="status" className="mt-3 text-xs text-emerald-300">
        Saved as the playlist "{saved}".
      </p>
    );
  return (
    <div className="mt-3 space-y-1">
      <p className="text-xs text-slate-300">Save the {files.length} files from this run as a playlist</p>
      <PlaylistNameForm
        label="Name for these files"
        submit="Save as playlist"
        onSubmit={async (name) => {
          const problem = await store.apply(createPlaylist(newId(), name, files.slice(0, PLAYLIST_ITEMS_MAX)));
          if (!problem) setSaved(name.trim());
          return problem;
        }}
      />
    </div>
  );
};

export default SaveAsPlaylist;

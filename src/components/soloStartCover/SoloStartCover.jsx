// SoloStartCover.jsx — the title's PLAY plate, held on screen while the one-tap solo start provisions its room
// (dec16 phone first-30s film: the room LOBBY — code, CHILL/HARD/CRAZY/HELL, players, START — flashed for ~0.5 s
// between the title's PLAY and the 3-2-1, a screen this path promises the player they never have to see).
//
// PURELY COSMETIC, like the screen wipe: App still renders off the live `view` (RoomScreen is mounted underneath);
// this only covers it while App's soloCover is up and view is 'room'. It holds no WS or game state, gates nothing,
// and App drops it on game_started (view 'game'), a server error, the menu, or after SOLO_COVER_MAX_MS whatever happens.
// Art = the painted plate asset (PlayPlate); the only motion is ConnectingContent's spinner (feedback during a wait).
import PlayPlate from '../playPlate/PlayPlate.jsx';
import ConnectingContent from '../ConnectingContent';
import './SoloStartCover.css';

export default function SoloStartCover() {
  return (
    <div className="ssc" data-testid="solo-start-cover" role="status" aria-label="Starting Word Bomb against a bot">
      <PlayPlate className="ssc-plate" word={null} nudge={false} disabled tabIndex={-1} aria-hidden="true">
        <span className="ssc-s"><ConnectingContent cold={false} /></span>
      </PlayPlate>
    </div>
  );
}

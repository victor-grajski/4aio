# Words for Direction map 01. Descriptions of the pictures follow each agent's own notes in its direction.py; pairings are my reasoning.
INTRO = ('Eight picture directions, four dialects of the sound and eight textures, all made from code by a swarm of agents in one round. '
         'Every one of them follows the same 64 second arc, so you can play any picture against any sound below and judge the pairs yourself.')
FINDINGS = []   # filled in build step from measurements, see findings.py

PICS = {
 'v1_liquid': dict(name='Liquid', done=False, material='paint', kind='field', depth='flat', order='turbulent, folds and pools', source='keeps a small flow state',
    what='Poured paint on black glass. Pigment is carried by slow currents and folds into marbled ribbons with wet, darkened edges. The nearest relative of the proof 02 picture, pushed toward bolder colour.',
    tex='Solvent lenses open in the paint.', tension='The masses thin out to fine strata.', colour='Ultramarine and vermilion on blue black, viridian in the shadows, naples yellow veins.',
    made='A flow map kept on a small grid between frames. About 0.2 s a frame on a processor.'),
 'v2_interference': dict(name='Interference', done=False, material='waves', kind='field', depth='flat', order='exact, built from circles and a grating', source='one formula per pixel',
    what='A wave tank seen from above. Rings from slowly circling centres are added like real waves, and what you see is their beating: fans and cells of moire that travel faster than the rings themselves.',
    tex='The field is seen through an uneven sheet of glass.', tension='The centres converge until the field is one bullseye.', colour='Cold steel on blue black with one vermilion accent.',
    made='Closed form, ready for a shader. Fine parallel lines over much of the frame, which broadcast guidance treats with care. About 0.1 s a frame.'),
 'v3_particles': dict(name='Particles', done=False, material='dust', kind='field you fly through', depth='deep', order='random points gathered into sheets and threads', source='keeps 300,000 point positions',
    what='A flight through deep dust. 300,000 points ride a smooth flow and are folded by slow compression waves, so the even dust gathers into sheets and threads the way a murmuration does.',
    tex='Large glassy lens discs drift across the view.', tension='The folds sharpen into razor threads and the flight slows.', colour='Ember copper and deep violet with turquoise zones.',
    made='Every point is moved and drawn each frame: about 0.2 s a frame on a processor, and a natural fit for a graphics chip. Its points twinkle, which shows in the flash count. The earliest draft of the eight. I raised its exposure.'),
 'v4_lightfog': dict(name='Light and fog', done=False, material='light', kind='place', depth='deep', order='one simple shape', source='one formula per pixel',
    what='A huge dark room full of haze. On the far wall one glowing aperture, under it a floor of coloured light with a fog bank rolling in it, and a few soft blades of solid light turning out of the opening.',
    tex='Threads of exhaled smoke cross the light.', tension='The aperture is squeezed to a slit.', colour='Turquoise and acid green light in cobalt haze.',
    made='Six haze layers computed per pixel, no state. The slowest moving and the brightest of the eight. About 0.2 s a frame.'),
 'v5_growth': dict(name='Growth', done=True, material='tissue', kind='field', depth='flat', order='self organised spots and stripes', source='keeps a chemical simulation',
    what='A living tissue that grows, divides and heals. Two simulated chemicals feed and starve each other, which gives coral, fingerprint and spot patterns that never repeat.',
    tex='Frost ferns grow across the tissue.', tension='The tissue is starved back to one central island.', colour='Acid lime and hot pink on navy and petrol, ice white frost.',
    made='A reaction and diffusion simulation stepped every frame, the standard two buffer pass on a graphics chip. 0.07 s a frame here.'),
 'v6_lattice': dict(name='Lattice', done=False, material='concrete', kind='place', depth='deep, one point perspective', order='strict repetition', source='one formula per pixel',
    what='An endless hall of concrete portal ribs, walked through at a steady pace. Two unseen lights throw slanted bars of emerald and red orange over ribs and floor.',
    tex='The floor becomes a black mirror pool.', tension='The opening narrows to a slot and fog thickens.', colour='Fluorescent emerald and signal red orange on near black concrete.',
    made='Closed form geometry, ready for a shader. The ribs pass at a steady rate of about two every three seconds, a visible pulse of its own that is not tied to the music. About 0.2 s a frame.'),
 'v7_body': dict(name='Body', done=False, material='stone', kind='figure', depth='an object in a void', order='one form', source='one formula per pixel',
    what='One pierced, rounded, stone like form in a black void. It turns all the time and slowly changes shape under three coloured lights. The only figure on a ground among the eight.',
    tex='A polished mirror skin creeps over the matte stone.', tension='The form is squeezed and twisted.', colour='Gold key light and ultramarine fill on warm black, pale rose rim.',
    made='A distance field marched per pixel, no state, ready for a shader. About 0.2 s a frame.'),
 'v8_trails': dict(name='Trails', done=True, material='echo', kind='field with a centre', depth='a tunnel of its own past', order='spiral, self similar', source='keeps its last frame',
    what='A video feedback loop. Each frame is the last frame zoomed, turned and faded, with a little new light fed in, so ribbons spiral inward and the picture is made of its own history.',
    tex='Slit scan threads are drawn across the loop.', tension='The zoom contracts everything into the eye.', colour='Amber and magenta ribbons on violet black, ice white seeds.',
    made='One feedback buffer, the cheapest kind of state on a graphics chip. 0.08 s a frame.'),
}
SOUNDS = {
 'a1_rumble': dict(name='Rumble hall', bpm=132, key='F', status='draft, agent cut off',
    what="Proof 02's own dialect taken further into the room. The space is the instrument.",
    low='A short tuned kick, and under it a rumble made from the kick through a long dark reverb, ducked so it swells between hits.',
    cycle='Distant knocks on a 3 bar and a 5 bar cycle.', top='Sparse soft hats off the beat.', tex='The air of a big empty hall, breathing over 7 to 11 seconds.'),
 'a2_toneloop': dict(name='Tone loop', bpm=128, key='G', status='draft, agent cut off',
    what='One hollow note that keeps coming round at an odd length, over a rolling low end. The most melodic of the four, and still one note.',
    low='A sub that rolls in sixteenths under the kick.', cycle='The note sits on a 5 step loop against the 16 step bar. It began on 7 and moved so it would not coincide with a neighbour.', top='One thin, very quiet sixteenth hat.', tex='Dust and rain.'),
 'a3_beating': dict(name='Beating tones', bpm=130, key='E', status='draft, agent cut off',
    what='Pairs of pure tones a few cycles apart, so the low end slowly throbs at its own rate against the kick. The darkest of the four, with the least top.',
    low='A beating drone under the kick.', cycle='The beat rate of the tone pairs, which is not a division of the bar.', top='A shaker, kept low.', tex='High glass sines that blink in and out.'),
 'a4_roll': dict(name='Polymeter roll', bpm=134, key='F', status='early draft, levels set by me',
    what='Several short cycles of different lengths turning against each other. The fastest of the four, with almost nothing between 1.4 and 5 kHz by design.',
    low='A sub in three against the kick in four.', cycle='Cycles of 3, 5 and 7 steps against the 16 step bar, and a knock in a dub delay.', top='Hats and ticks on the 7 step loop.', tex='A bowed sheet of metal.'),
}
TEXTURES = {
 'air': dict(name='Air', what='Filtered noise that opens and closes like breath, three breaths of four seconds.', fits='Rumble hall. Light and fog, Lattice.'),
 'dust': dict(name='Dust', what='Clicks and crackle in free time, with one small cluster that returns like a record turning.', fits='Tone loop. Particles, Growth.'),
 'metal': dict(name='Metal', what='A sheet of metal a long way off, struck softly and bowed with noise.', fits='Polymeter roll, Rumble hall. Lattice, Body.'),
 'glass': dict(name='Glass', what='Pairs of pure high tones that beat against each other and blink in and out. No noise at all.', fits='Beating tones, though it is tuned for F. Interference.'),
 'ghost': dict(name='Ghost', what='Three distant murmuring voices with syllables and phrases and no words, mostly reverb.', fits='The nearest thing here to the spoken word you asked the mix for. Trails, Body.'),
 'field': dict(name='Field', what='A place: rain, gusting wind, one distant car passing, room tone.', fits='Tone loop. Liquid.'),
 'swell': dict(name='Swell', what='Notes on F and C played backwards into a long reverb, so they grow and then stop.', fits='Rumble hall and Polymeter roll, which are in F. Trails.'),
 'machine': dict(name='Machine', what='An electrical hum, a faint buzz, relay clacks and slow servo glides.', fits='Polymeter roll. Lattice.'),
}
PAIR = {'v1_liquid': {'a1_rumble': 2, 'a2_toneloop': 1}, 'v2_interference': {'a3_beating': 2, 'a4_roll': 1}, 'v3_particles': {'a2_toneloop': 2, 'a1_rumble': 1}, 'v4_lightfog': {'a1_rumble': 2, 'a3_beating': 1},
        'v5_growth': {'a2_toneloop': 2, 'a1_rumble': 1}, 'v6_lattice': {'a4_roll': 2, 'a1_rumble': 1}, 'v7_body': {'a3_beating': 2, 'a1_rumble': 1}, 'v8_trails': {'a4_roll': 2, 'a2_toneloop': 1}}
PAIR_WHY = [
 '<b>Rumble hall with Light and fog or Lattice.</b> The sound is a room and those two pictures are rooms. Reverb is to sound what haze is to light.',
 '<b>Tone loop with Growth or Particles.</b> One note that returns slightly changed, over pictures made of many small things that slowly reorganise.',
 '<b>Beating tones with Interference or Body.</b> Moire is beating you can see: two close patterns making a slow third one. The Body is the visual match for a single sustained tone.',
 '<b>Polymeter roll with Trails or Lattice.</b> Feedback is a delay line for pictures, and this dialect lives in its delay. The ribs of the Lattice are the one visible cycle on the page.',
 '<b>Liquid goes with most things.</b> It is the least specific picture, which makes it a good bridge and a weak identity for a track of its own.',
]
BLEND_SHOW = [
 ('v7_body', 'v8_trails', 'screen', 56, 'The stone sits in the eye of the spiral and both stay legible.'),
 ('v5_growth', 'v7_body', 'inside', 56, 'Tissue as the skin of the stone. The Body gives the shape, Growth gives the surface.'),
 ('v1_liquid', 'v7_body', 'inside', 56, 'Paint as the skin of the stone.'),
 ('v4_lightfog', 'v6_lattice', 'screen', 24, 'The aperture at the end of the hall. Two places fuse into one room.'),
 ('v6_lattice', 'v7_body', 'screen', 56, 'The Body standing in the hall.'),
 ('v4_lightfog', 'v8_trails', 'screen', 43, 'At the breath: the slit of light inside the spiral.'),
 ('v3_particles', 'v7_body', 'screen', 56, 'Dust drifting past the stone.'),
 ('v1_liquid', 'v2_interference', 'crossfade', 56, 'The highest score of all pairs and, to my eye, crowded: two full fields at once. The score counts surviving edges and cannot see crowding.'),
 ('v2_interference', 'v5_growth', 'screen', 56, 'Two fine grained fields. The agents of both predicted this clash, and it is the busiest still on the page.'),
]
ROUTE = [
 ('v4_lightfog', 'a1_rumble', 'Air', 'Open in a room: slow light, the heaviest and simplest picture, the dialect nearest proof 02.'),
 ('v6_lattice', 'a4_roll', 'Metal', 'The room becomes a hall and starts to move. Same key as the first stop.'),
 ('v8_trails', 'a2_toneloop', 'Dust', 'The hall dissolves into its own echo. The one note of the loop gives the spiral a centre.'),
 ('v7_body', 'a3_beating', 'Glass', 'One object appears in the eye of the spiral. Growth or Liquid can creep over it as a skin.'),
 ('v1_liquid', 'a1_rumble', 'Field', 'The object melts into paint and the set returns to where proof 02 began.'),
]
REGIONS_EMPTY = [
 '<b>Tight coupling with no flashing.</b> Most synced work flashes on the kick. A flash on every kick at these tempos is about 2.2 a second, and on every eighth note 4.3, past the common limit of 3. Everything on this page already sits in this gap.',
 '<b>Slow light against a pulse.</b> The language of light installations, set to techno. Light and fog is a first step.',
 '<b>Dark dominant screens</b>, and <b>simulations such as growth and fluids</b> on dark hypnotic techno.',
 '<b>Animated architecture.</b> Lattice is a first step.',
 '<b>Visible polymeter.</b> Cycles of different lengths shown as cycles.',
 '<b>Picture drives sound.</b> Everything found runs the other way.',
 '<b>Composed drift</b> between being in sync and out of it.',
 'Crowded, for contrast: monochrome line and data work locked to the beat, darkness with fog and one operator, noise fields from the common node tools, and deliberate overload.',
]
REGIONS_UNSKETCHED = [
 '<b>Coupling.</b> The largest hole. Nothing here reads the kick, the bar, a single part or a single note, and nothing sends anything from picture back to sound.',
 '<b>Writing and glyphs.</b> Marks that look like script and say nothing.',
 '<b>Grids of cells.</b> Pixel level automata, tiles, weaving.',
 '<b>Land.</b> Terrain, horizon, weather.',
 '<b>Pictures from learned models.</b> The region your own studio work sits in. Left out here because everything was to be made from scratch.',
 '<b>Sound outside the style.</b> By your choice. The four dialects differ far less than the eight pictures do.',
]

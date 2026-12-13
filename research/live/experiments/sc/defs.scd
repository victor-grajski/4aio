// Compile the synth definitions used by the experiments to ./defs/*.scsyndef
// run: QT_QPA_PLATFORM=offscreen sclang -D defs.scd   (cwd = /home/user/live/sc)
(
var dir = thisProcess.nowExecutingPath.dirname +/+ "defs";
// kick-like click. First sample is exactly 1.0 (Impulse) so onsets can be read to the sample.
// "kickBlk" uses Out (start snaps to the 64-sample control block), "kick" uses OffsetOut (sample-accurate start).
SynthDef(\kick, { |out = 0, amp = 0.5|
	var env = EnvGen.ar(Env.perc(0.0005, 0.18, 1, -6), doneAction: 2);
	var pitch = EnvGen.ar(Env([220, 55, 45], [0.03, 0.15], \exp));
	var sig = SinOsc.ar(pitch, 0.5pi) * env * amp + Impulse.ar(0);
	OffsetOut.ar(out, sig.clip(-1, 1));
}).writeDefFile(dir);
SynthDef(\kickBlk, { |out = 0, amp = 0.5|
	var env = EnvGen.ar(Env.perc(0.0005, 0.18, 1, -6), doneAction: 2);
	var pitch = EnvGen.ar(Env([220, 55, 45], [0.03, 0.15], \exp));
	var sig = SinOsc.ar(pitch, 0.5pi) * env * amp + Impulse.ar(0);
	Out.ar(out, sig.clip(-1, 1));
}).writeDefFile(dir);
// sustained filtered saw; cutoff glides linearly (VarLag) over lagTime when set. ch0 audio, ch1 = cutoff/20000 as a probe.
SynthDef(\glide, { |out = 0, cutoff = 400, lagTime = 4, amp = 0.2, gate = 1|
	var c = VarLag.kr(cutoff, lagTime, warp: \lin);
	var env = EnvGen.kr(Env.asr(0.01, 1, 0.05), gate, doneAction: 2);
	var sig = RLPF.ar(Saw.ar(55), c, 0.5) * amp * env;
	Out.ar(out, [sig, K2A.ar(c / 20000)]);
}).writeDefFile(dir);
// same but exponential Lag (the usual \cutoff.kr(400, lag) idiom)
SynthDef(\glideExp, { |out = 0, cutoff = 400, lagTime = 4, amp = 0.2, gate = 1|
	var c = Lag.kr(cutoff, lagTime);
	var env = EnvGen.kr(Env.asr(0.01, 1, 0.05), gate, doneAction: 2);
	var sig = RLPF.ar(Saw.ar(55), c, 0.5) * amp * env;
	Out.ar(out, [sig, K2A.ar(c / 20000)]);
}).writeDefFile(dir);
// simple sustained voice for CPU load test: detuned saw pair through a low-pass with slow LFO
SynthDef(\voice, { |out = 0, freq = 110, amp = 0.005, gate = 1|
	var env = EnvGen.kr(Env.asr(0.01, 1, 0.05), gate, doneAction: 2);
	var sig = RLPF.ar(Saw.ar(freq * [1, 1.007]).sum, SinOsc.kr(0.1, Rand(0, 6.28)).range(300, 2000), 0.4);
	Out.ar(out, sig * amp * env);
}).writeDefFile(dir);
// recorder: writes the first 2 output buses to a buffer opened with /b_alloc + /b_write (leaveOpen)
SynthDef(\rec2, { |bufnum = 0|
	DiskOut.ar(bufnum, In.ar(0, 2));
}).writeDefFile(dir);
// like \voice but with no random UGen (LFO phase is a control), to test render-to-render determinism
SynthDef(\voiceFixed, { |out = 0, freq = 110, amp = 0.005, gate = 1, phase = 0|
	var env = EnvGen.kr(Env.asr(0.01, 1, 0.05), gate, doneAction: 2);
	var sig = RLPF.ar(Saw.ar(freq * [1, 1.007]).sum, SinOsc.kr(0.1, phase).range(300, 2000), 0.4);
	Out.ar(out, sig * amp * env);
}).writeDefFile(dir);
// 6 amplitude followers on audio buses 0..5, sent back to clients (after /notify 1) 30 times a second as /meter,
// with the synth's own audio-clock time (seconds since it started) so a painter can place them in audio time.
SynthDef(\meter6, { |rate = 30|
	var amps = Amplitude.kr(In.ar(0, 6), 0.005, 0.1);
	SendReply.kr(Impulse.kr(rate), '/meter', amps ++ [Sweep.kr(0, 1)]);
}).writeDefFile(dir);
"DEFS_WRITTEN".postln;
0.exit;
)

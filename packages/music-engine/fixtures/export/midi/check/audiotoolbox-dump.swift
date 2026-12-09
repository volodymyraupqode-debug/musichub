// Independent reader check for the MIDI export fixtures (macOS only; not run in CI).
//
// Reads a Standard MIDI File with Apple's AudioToolbox (`MusicSequenceFileLoad`), the system's own
// SMF parser, and prints what it understood as JSON: the time resolution, the tempo track (tempo,
// time and key signatures, other meta events) and every track's channel messages and notes, with
// times in ticks. MusicHub's code is not involved. Usage:
//
//   swift audiotoolbox-dump.swift file.mid > file.json
//
// AudioToolbox moves the first track of a format-1 file (the conductor track) into its tempo track
// and pairs note-on/note-off into notes with a duration; a note-on without a matching note-off, or
// a malformed chunk, makes the load fail or the note disappear.
import AudioToolbox
import Foundation

func fail(_ message: String) -> Never {
  FileHandle.standardError.write((message + "\n").data(using: .utf8)!)
  exit(1)
}

guard CommandLine.arguments.count == 2 else { fail("usage: audiotoolbox-dump.swift file.mid") }
let url = URL(fileURLWithPath: CommandLine.arguments[1])

var sequenceRef: MusicSequence?
guard NewMusicSequence(&sequenceRef) == noErr, let sequence = sequenceRef else { fail("NewMusicSequence") }
let loaded = MusicSequenceFileLoad(sequence, url as CFURL, .midiType, MusicSequenceLoadFlags())
guard loaded == noErr else { fail("MusicSequenceFileLoad failed: \(loaded)") }

var tempoTrackRef: MusicTrack?
MusicSequenceGetTempoTrack(sequence, &tempoTrackRef)
guard let tempoTrack = tempoTrackRef else { fail("no tempo track") }
var resolution: Int16 = 0
var size: UInt32 = UInt32(MemoryLayout<Int16>.size)
MusicTrackGetProperty(tempoTrack, kSequenceTrackProperty_TimeResolution, &resolution, &size)

func ticks(_ beats: MusicTimeStamp) -> Int { Int((beats * Double(resolution)).rounded()) }

func events(of track: MusicTrack) -> [[String: Any]] {
  var iteratorRef: MusicEventIterator?
  NewMusicEventIterator(track, &iteratorRef)
  guard let iterator = iteratorRef else { return [] }
  defer { DisposeMusicEventIterator(iterator) }
  var list: [[String: Any]] = []
  var hasEvent: DarwinBoolean = false
  MusicEventIteratorHasCurrentEvent(iterator, &hasEvent)
  while hasEvent.boolValue {
    var time: MusicTimeStamp = 0
    var type: MusicEventType = 0
    var data: UnsafeRawPointer?
    var length: UInt32 = 0
    MusicEventIteratorGetEventInfo(iterator, &time, &type, &data, &length)
    var entry: [String: Any] = ["tick": ticks(time)]
    if let data = data {
      switch type {
      case kMusicEventType_MIDINoteMessage:
        let note = data.load(as: MIDINoteMessage.self)
        entry["type"] = "note"
        entry["channel"] = Int(note.channel)
        entry["key"] = Int(note.note)
        entry["velocity"] = Int(note.velocity)
        entry["duration"] = ticks(MusicTimeStamp(note.duration))
      case kMusicEventType_MIDIChannelMessage:
        let message = data.load(as: MIDIChannelMessage.self)
        entry["type"] = "channel"
        entry["status"] = Int(message.status)
        entry["data1"] = Int(message.data1)
        entry["data2"] = Int(message.data2)
      case kMusicEventType_ExtendedTempo:
        entry["type"] = "tempo"
        entry["bpm"] = data.load(as: ExtendedTempoEvent.self).bpm
      case kMusicEventType_Meta:
        let metaType = data.load(as: UInt8.self)
        let dataLength = Int(data.load(fromByteOffset: 4, as: UInt32.self))
        let bytes = (0..<dataLength).map { Int(data.load(fromByteOffset: 8 + $0, as: UInt8.self)) }
        entry["type"] = "meta"
        entry["meta"] = Int(metaType)
        entry["data"] = bytes
      default:
        entry["type"] = "other-\(type)"
      }
    }
    list.append(entry)
    MusicEventIteratorNextEvent(iterator)
    MusicEventIteratorHasCurrentEvent(iterator, &hasEvent)
  }
  return list
}

/// The track's length in ticks as AudioToolbox records it (its End of Track time).
func length(of track: MusicTrack) -> Int {
  var value: MusicTimeStamp = 0
  var valueSize = UInt32(MemoryLayout<MusicTimeStamp>.size)
  MusicTrackGetProperty(track, kSequenceTrackProperty_TrackLength, &value, &valueSize)
  return ticks(value)
}

var trackCount: UInt32 = 0
MusicSequenceGetTrackCount(sequence, &trackCount)
var tracks: [[[String: Any]]] = []
var lengths: [Int] = []
for index in 0..<trackCount {
  var trackRef: MusicTrack?
  MusicSequenceGetIndTrack(sequence, index, &trackRef)
  if let track = trackRef {
    tracks.append(events(of: track))
    lengths.append(length(of: track))
  }
}
let output: [String: Any] = [
  "resolution": Int(resolution),
  "tempoTrack": events(of: tempoTrack),
  "tempoTrackLength": length(of: tempoTrack),
  "trackLengths": lengths,
  "tracks": tracks,
]
let json = try JSONSerialization.data(withJSONObject: output, options: [.sortedKeys])
FileHandle.standardOutput.write(json)
FileHandle.standardOutput.write("\n".data(using: .utf8)!)

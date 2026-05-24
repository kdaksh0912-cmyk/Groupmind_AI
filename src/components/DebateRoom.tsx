import { useEffect, useState, useRef } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { io } from "socket.io-client";
import {
  ArrowLeft,
  Mic,
  MicOff,
  ThumbsDown,
  ThumbsUp,
  Send,
  Timer,
} from "lucide-react";
import VoiceVisualizer from "./VoiceVisualizer";

const socket = io("http://localhost:5001");

interface DebateMeta {
  id: string;
  title: string;
  description: string;
  createdBy?: string;
  debaters?: string[];
  spectators?: string[];
  durationMinutes?: number;
  createdAt?: string;
  startedAt?: string;
}

interface DebateMessage {
  id: string;
  text: string;
  author: string;
  timestamp: number;
  votes: number;
}

type Role = "debater_A" | "debater_B" | "spectator";

const STORAGE_KEY = "groupmind_debates";

const DebateRoom = () => {
  const { topicId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const initialDebate = (location.state?.debate as DebateMeta) || null;
  const initialRole: Role = location.state?.role || "spectator";

  const [role] = useState<Role>(initialRole);
  const [debate, setDebate] = useState<DebateMeta | null>(initialDebate);
  const [messages, setMessages] = useState<DebateMessage[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [transcription, setTranscription] = useState("");
  const [textArgument, setTextArgument] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [level, setLevel] = useState(0);
  const [timeLeft, setTimeLeft] = useState<number | null>(null);

  const audioContextRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recordingRef = useRef<boolean>(false);

  const debaterCount = debate?.debaters?.length || 0;
  const waitingForOpponent = role !== "spectator" && debaterCount < 2;
  const debateStarted = Boolean(debate?.startedAt) && debaterCount >= 2;
  const debateEnded = timeLeft === 0;

  const getSavedDebate = (): DebateMeta | null => {
    if (!topicId) return null;

    try {
      const savedDebates: DebateMeta[] = JSON.parse(
        localStorage.getItem(STORAGE_KEY) || "[]"
      );

      return savedDebates.find((d) => d.id === topicId) || null;
    } catch (error) {
      console.error("Failed to load debate:", error);
      return null;
    }
  };

  const updateSavedDebate = (updatedDebate: DebateMeta) => {
    try {
      const savedDebates: DebateMeta[] = JSON.parse(
        localStorage.getItem(STORAGE_KEY) || "[]"
      );

      const updatedDebates = savedDebates.map((d) =>
        d.id === updatedDebate.id ? updatedDebate : d
      );

      localStorage.setItem(STORAGE_KEY, JSON.stringify(updatedDebates));
      setDebate(updatedDebate);
    } catch (error) {
      console.error("Failed to update debate:", error);
    }
  };

  useEffect(() => {
    const loadRoom = () => {
      const savedDebate = getSavedDebate();

      if (savedDebate) {
        setDebate(savedDebate);
      }
    };

    loadRoom();

    const interval = setInterval(loadRoom, 1000);

    return () => clearInterval(interval);
  }, [topicId]);

  useEffect(() => {
    if (!debate) return;

    const durationMinutes = debate.durationMinutes || 5;

    if (!debate.startedAt || (debate.debaters?.length || 0) < 2) {
      setTimeLeft(durationMinutes * 60);
      return;
    }

    const updateTimer = () => {
      const startTime = new Date(debate.startedAt as string).getTime();
      const endTime = startTime + durationMinutes * 60 * 1000;
      const remainingSeconds = Math.max(
        0,
        Math.ceil((endTime - Date.now()) / 1000)
      );

      setTimeLeft(remainingSeconds);

      if (remainingSeconds <= 0) {
        stopSpeaking();
        setError("Debate time is over.");
      }
    };

    updateTimer();

    const interval = setInterval(updateTimer, 1000);

    return () => clearInterval(interval);
  }, [debate?.startedAt, debate?.durationMinutes, debate?.debaters?.length]);

  const formatTime = (seconds: number | null) => {
    if (seconds === null) return "--:--";

    const minutes = Math.floor(seconds / 60);
    const secs = seconds % 60;

    return `${minutes}:${secs.toString().padStart(2, "0")}`;
  };

  const startSpeaking = async () => {
    if (!topicId) return;

    if (waitingForOpponent) {
      setError("Waiting for another debater to join.");
      return;
    }

    if (debateEnded) {
      setError("Debate time is over.");
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError(
        "Microphone access is not supported. Open the app using localhost in Chrome or Edge."
      );
      return;
    }

    try {
      setError(null);

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          sampleRate: 16000,
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      streamRef.current = stream;

      const AudioContextClass =
        window.AudioContext || (window as any).webkitAudioContext;

      const audioContext = new AudioContextClass({
        sampleRate: 16000,
      });

      audioContextRef.current = audioContext;

      if (audioContext.state === "suspended") {
        await audioContext.resume();
      }

      const source = audioContext.createMediaStreamSource(stream);
      const processor = audioContext.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      processor.onaudioprocess = (event) => {
        if (!recordingRef.current) return;

        const inputData = event.inputBuffer.getChannelData(0);

        let sum = 0;
        for (let i = 0; i < inputData.length; i++) {
          sum += Math.abs(inputData[i]);
        }

        const average = sum / inputData.length;
        const currentLevel = Math.min(100, average * 1000);
        setLevel(currentLevel);

        const int16Array = new Int16Array(inputData.length);

        for (let i = 0; i < inputData.length; i++) {
          int16Array[i] = Math.max(
            -32768,
            Math.min(32767, inputData[i] * 32767)
          );
        }

        socket.emit("send_audio_data", {
          debateId: topicId,
          audioData: Array.from(int16Array),
        });
      };

      source.connect(processor);
      processor.connect(audioContext.destination);

      recordingRef.current = true;
      setIsRecording(true);

      socket.emit("start_speech_to_text", {
        debateId: topicId,
        mode: "transcript",
      });
    } catch (error) {
      console.error("Recording error:", error);
      setError(
        `Could not access microphone: ${
          error instanceof Error ? error.message : "Unknown error"
        }`
      );
      setIsRecording(false);
      recordingRef.current = false;
    }
  };

  const stopSpeaking = () => {
    recordingRef.current = false;
    setIsRecording(false);
    setLevel(0);

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        console.log("Processor already disconnected");
      }
    }

    if (audioContextRef.current) {
      audioContextRef.current.close();
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
    }

    processorRef.current = null;
    audioContextRef.current = null;
    streamRef.current = null;

    if (topicId) {
      socket.emit("stop_speech_to_text", { debateId: topicId });
    }
  };

  const clearTranscription = () => {
    setTranscription("");
  };

  useEffect(() => {
    if (!topicId) return;

    socket.emit("join_debate", topicId);

    socket.on("debate_messages_update", (data: DebateMessage[]) => {
      setMessages(data);
    });

    socket.on(
      "live_transcript_update",
      (data: {
        text: string;
        speaker: string;
        timestamp: number;
        debateId: string;
      }) => {
        setTranscription(data.text);
        setError(null);
      }
    );

    socket.on("speech_ready", () => {
      setError(null);
    });

    socket.on("speech_error", (data: { error: string }) => {
      setError(data.error);
      setIsRecording(false);
      recordingRef.current = false;
    });

    socket.on("speech_disconnected", () => {
      setIsRecording(false);
      recordingRef.current = false;
    });

    socket.on("role_assigned", (assignedRole: string) => {
      console.log(`Assigned role: ${assignedRole}`);
    });

    socket.on("connect", () => {
      console.log("Connected to Socket.IO server");
    });

    socket.on("disconnect", () => {
      setError("Disconnected from server");
      setIsRecording(false);
      recordingRef.current = false;
    });

    return () => {
      socket.emit("leave_debate", topicId);
      socket.off("debate_messages_update");
      socket.off("live_transcript_update");
      socket.off("speech_ready");
      socket.off("speech_error");
      socket.off("speech_disconnected");
      socket.off("role_assigned");
      socket.off("connect");
      socket.off("disconnect");
      stopSpeaking();
    };
  }, [topicId]);

  const getAuthorName = () => {
    if (role === "debater_A") return "Debater A";
    if (role === "debater_B") return "Debater B";
    return "User";
  };

  const sendMessageToDebate = (text: string) => {
    if (!topicId) return;

    const cleanText = text.trim();

    if (!cleanText) return;

    const message: DebateMessage = {
      id: Date.now().toString(),
      text: cleanText,
      author: getAuthorName(),
      timestamp: Date.now(),
      votes: 0,
    };

    socket.emit("send_message", {
      debateId: topicId,
      message,
    });
  };

  const handleStopSpeaking = () => {
    stopSpeaking();

    const text = transcription.trim();

    if (!text) return;

    sendMessageToDebate(text);
    clearTranscription();
  };

  const sendTextArgument = () => {
    if (waitingForOpponent) {
      setError("Waiting for another debater to join.");
      return;
    }

    if (debateEnded) {
      setError("Debate time is over.");
      return;
    }

    sendMessageToDebate(textArgument);
    setTextArgument("");
  };

  const voteMessage = (messageId: string, delta: 1 | -1) => {
    if (!topicId) return;

    socket.emit("vote_message", {
      debateId: topicId,
      messageId,
      userId: socket.id,
      delta,
    });
  };

  const roleLabel =
    role === "debater_A"
      ? "You are Debater A"
      : role === "debater_B"
      ? "You are Debater B"
      : "You are a Spectator";

  const timerStatus = waitingForOpponent
    ? "Waiting to Start"
    : debateEnded
    ? "Time Over"
    : debateStarted
    ? "Debate Started"
    : "Waiting to Start";

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-7xl mx-auto px-4 py-6">
        <div className="flex items-center gap-3 mb-6">
          <button
            onClick={() => navigate("/dashboard")}
            className="p-2 rounded-lg bg-secondary hover:bg-secondary/80"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <div>
            <h1 className="text-2xl font-bold">
              {debate?.title || "Live Debate"}
            </h1>

            {debate?.description && (
              <p className="text-sm text-muted-foreground mt-1">
                {debate.description}
              </p>
            )}

            <p className="text-xs text-muted-foreground mt-1">{roleLabel}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <div className="card-base p-6">
              <div className="mb-4 flex flex-wrap items-center justify-center gap-3">
                <div className="px-4 py-2 rounded-xl bg-secondary font-semibold flex items-center gap-2">
                  <Timer className="w-4 h-4" />
                  Time Left: {formatTime(timeLeft)}
                </div>

                <span
                  className={`text-sm font-medium ${
                    debateEnded
                      ? "text-red-600"
                      : waitingForOpponent
                      ? "text-yellow-600"
                      : "text-green-600"
                  }`}
                >
                  {timerStatus}
                </span>
              </div>

              {role === "spectator" ? (
                <div className="text-muted-foreground py-6 text-center">
                  Spectators can watch the debate, but cannot send arguments.
                </div>
              ) : (
                <>
                  {waitingForOpponent && (
                    <div className="mb-4 p-4 rounded-xl bg-yellow-50 text-yellow-700 border border-yellow-200 text-center font-medium">
                      Waiting for another debater to join. The timer will start
                      when 2 debaters are inside the room.
                    </div>
                  )}

                  {debateEnded && (
                    <div className="mb-4 p-4 rounded-xl bg-red-50 text-red-700 border border-red-200 text-center font-medium">
                      Debate time is over. You cannot send more arguments.
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-4 items-start">
                    <div className="space-y-3">
                      <textarea
                        value={textArgument}
                        onChange={(e) => setTextArgument(e.target.value)}
                        placeholder={
                          waitingForOpponent
                            ? "Waiting for another debater to join..."
                            : "Type your debate argument here..."
                        }
                        disabled={waitingForOpponent || debateEnded}
                        className="input-base min-h-[150px] resize-none"
                      />

                      <button
                        onClick={sendTextArgument}
                        disabled={
                          waitingForOpponent ||
                          debateEnded ||
                          !textArgument.trim()
                        }
                        className="btn-primary w-full py-3 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <Send className="w-4 h-4" />
                        Send Text Argument
                      </button>
                    </div>

                    <div className="flex flex-col items-center gap-4">
                      <button
                        onClick={
                          isRecording ? handleStopSpeaking : startSpeaking
                        }
                        disabled={waitingForOpponent || debateEnded}
                        className="px-6 py-3 rounded-xl bg-primary text-primary-foreground flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                      >
                        {waitingForOpponent ? (
                          <>
                            <Mic className="w-5 h-5" />
                            Waiting
                          </>
                        ) : isRecording ? (
                          <>
                            <MicOff className="w-5 h-5" />
                            Stop Speech
                          </>
                        ) : (
                          <>
                            <Mic className="w-5 h-5" />
                            Speech to Text
                          </>
                        )}
                      </button>

                      <VoiceVisualizer level={level} active={isRecording} />
                    </div>
                  </div>

                  <div className="mt-4 min-h-[80px] p-4 bg-secondary rounded-lg text-left text-sm">
                    {transcription ||
                      "Speech transcription will appear here..."}
                  </div>

                  {error && (
                    <div className="text-red-500 mt-2 text-sm text-center">
                      {error}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="card-base p-4 max-h-[70vh] overflow-y-auto">
            <h2 className="text-lg font-bold mb-3">Debate Transcript</h2>

            {messages.length === 0 && (
              <p className="text-muted-foreground text-sm">
                No arguments yet. Once debaters speak or type, transcripts will
                appear here.
              </p>
            )}

            <div className="space-y-3">
              {messages.map((msg) => (
                <div key={msg.id} className="p-3 rounded-lg bg-secondary">
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-xs text-muted-foreground">
                      {msg.author} •{" "}
                      {new Date(msg.timestamp).toLocaleTimeString()}
                    </span>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => voteMessage(msg.id, 1)}
                        className="p-1 rounded bg-primary/10"
                      >
                        <ThumbsUp className="w-4 h-4" />
                      </button>

                      <span className="text-sm font-semibold w-6 text-center">
                        {msg.votes}
                      </span>

                      <button
                        onClick={() => voteMessage(msg.id, -1)}
                        className="p-1 rounded bg-destructive/10"
                      >
                        <ThumbsDown className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <p className="text-sm">{msg.text}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DebateRoom;
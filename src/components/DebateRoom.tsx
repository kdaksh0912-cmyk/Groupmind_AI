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
  LogOut,
  Square,
  Users,
  Eye,
  Crown,
  Copy,
  Radio,
  MessageSquare,
  AlertCircle,
  Activity,
} from "lucide-react";
import VoiceVisualizer from "./VoiceVisualizer";
import { getCurrentUser } from "@/lib/authService";
import { submitArgument } from "@/lib/scoringService";

const SOCKET_URL =
  window.location.hostname === "localhost"
    ? "http://localhost:5001"
    : `http://${window.location.hostname}:5001`;

const socket = io(SOCKET_URL, {
  auth: {
    token: localStorage.getItem("authToken"),
  },
});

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
  status?: "pending" | "active" | "completed";
}

interface DebateMessage {
  id: string;
  text: string;
  author: string;
  timestamp: number;
  votes: number;
  aiScore?: number;
  aiFeedback?: string;
  aiScores?: {
    logic_score?: number;
    evidence_score?: number;
    tone_score?: number;
    persuasiveness_score?: number;
    overall_score?: number;
    feedback?: string;
  };
}

type Role = "debater_A" | "debater_B" | "spectator";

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
  const [speechBuffer, setSpeechBuffer] = useState("");
  const [textArgument, setTextArgument] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [level, setLevel] = useState(0);
  const [timeLeft, setTimeLeft] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{
    type: "info" | "success" | "danger";
    message: string;
  } | null>(null);

  const audioContextRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recordingRef = useRef<boolean>(false);
  const bannerTimeoutRef = useRef<number | null>(null);
  const debateRef = useRef<DebateMeta | null>(debate);
  const messagesRef = useRef<DebateMessage[]>([]);

  const currentUser = getCurrentUser();
  const userEmail = currentUser?.email || "";

  useEffect(() => {
    debateRef.current = debate;
  }, [debate]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const debaters = debate?.debaters || [];
  const spectators = debate?.spectators || [];
  const debaterCount = debaters.length;

  const isCreator = debate?.createdBy === userEmail;
  const isDebater = role !== "spectator";
  const waitingForOpponent = isDebater && debaterCount < 2;
  const debateStarted =
    debate?.status === "active" || (Boolean(debate?.startedAt) && debaterCount >= 2);
  const debateEnded = timeLeft === 0;

  const currentUserDebaterLabel =
    role === "debater_A"
      ? "Debater A"
      : role === "debater_B"
      ? "Debater B"
      : "Spectator";

  const formatTime = (seconds: number | null) => {
    if (seconds === null) return "--:--";

    const minutes = Math.floor(seconds / 60);
    const secs = seconds % 60;

    return `${minutes}:${secs.toString().padStart(2, "0")}`;
  };

  const timerStatus = waitingForOpponent
    ? "Waiting to Start"
    : debateEnded
    ? "Time Over"
    : debateStarted
    ? "Live Debate"
    : "Waiting to Start";

  const getTimerStyle = () => {
    if (debateEnded) return "bg-red-100 text-red-700 border-red-200";
    if (waitingForOpponent) return "bg-yellow-100 text-yellow-700 border-yellow-200";
    if (timeLeft !== null && timeLeft <= 30) {
      return "bg-red-100 text-red-700 border-red-200";
    }
    return "bg-green-100 text-green-700 border-green-200";
  };

  const getStatusStyle = () => {
    if (debateEnded) return "bg-red-100 text-red-700 border-red-200";
    if (waitingForOpponent) return "bg-yellow-100 text-yellow-700 border-yellow-200";
    return "bg-green-100 text-green-700 border-green-200";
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
    setSpeechBuffer("");
  };

  const showStatusBanner = (
    message: string,
    type: "info" | "success" | "danger" = "info"
  ) => {
    setStatusBanner({ message, type });

    if (bannerTimeoutRef.current) {
      clearTimeout(bannerTimeoutRef.current);
    }

    bannerTimeoutRef.current = window.setTimeout(() => {
      setStatusBanner(null);
      navigate("/dashboard");
    }, 1500);
  };

  const saveDebateToHistory = (
    endedDebate: DebateMeta,
    finalMessages: DebateMessage[],
    endedReason: "manual" | "timeout" | "ended" = "ended"
  ) => {
    if (!userEmail || !endedDebate?.id) return;

    const wasInvolved =
      endedDebate.createdBy === userEmail ||
      endedDebate.debaters?.includes(userEmail) ||
      endedDebate.spectators?.includes(userEmail);

    if (!wasInvolved) return;

    const historyKey = `history_${userEmail}`;
    const savedHistory = JSON.parse(localStorage.getItem(historyKey) || "[]");

    const alreadyExists = savedHistory.some(
      (item: { id: string }) => item.id === endedDebate.id
    );

    if (alreadyExists) return;

    const myRoleLabel = currentUserDebaterLabel;

    const userMessages = finalMessages.filter(
      (msg) => msg.author === myRoleLabel || msg.author === "You"
    );

    const opponentMessages = finalMessages.filter(
      (msg) => msg.author !== myRoleLabel && msg.author !== "You"
    );

    const getMessageScore = (msg: DebateMessage) =>
      msg.aiScore ||
      msg.aiScores?.overall_score ||
      msg.votes ||
      0;

    const userTotalScore = userMessages.reduce(
      (total, msg) => total + getMessageScore(msg),
      0
    );

    const opponentTotalScore = opponentMessages.reduce(
      (total, msg) => total + getMessageScore(msg),
      0
    );

    const finalScore = Math.round(userTotalScore);

    let result: "Won" | "Lost" | "Practice" = "Practice";

    if (userMessages.length > 0 && opponentMessages.length > 0) {
      if (userTotalScore > opponentTotalScore) result = "Won";
      else if (userTotalScore < opponentTotalScore) result = "Lost";
      else result = "Practice";
    }

    const average = (values: number[]) =>
      values.length > 0
        ? Math.round(values.reduce((a, b) => a + b, 0) / values.length)
        : 0;

    const logicAvg = average(
      userMessages.map((msg) => msg.aiScores?.logic_score || 0).filter(Boolean)
    );

    const evidenceAvg = average(
      userMessages.map((msg) => msg.aiScores?.evidence_score || 0).filter(Boolean)
    );

    const toneAvg = average(
      userMessages.map((msg) => msg.aiScores?.tone_score || 0).filter(Boolean)
    );

    const persuasiveAvg = average(
      userMessages
        .map((msg) => msg.aiScores?.persuasiveness_score || 0)
        .filter(Boolean)
    );

    const historyItem = {
      id: endedDebate.id,
      topic: endedDebate.title || "Untitled Debate",
      date: new Date().toISOString(),
      result,
      opponent:
        endedDebate.debaters && endedDebate.debaters.length >= 2
          ? endedDebate.debaters.find((email) => email !== userEmail) ||
            "Another Debater"
          : "No opponent",
      finalScore,
      rounds: [
        { name: "Opening", scoreA: 0, scoreB: 0 },
        { name: "Rebuttal", scoreA: 0, scoreB: 0 },
        { name: "Closing", scoreA: 0, scoreB: 0 },
      ],
      aiScores: {
        logic: logicAvg,
        evidence: evidenceAvg,
        tone: toneAvg,
        persuasiveness: persuasiveAvg,
      },
      userEmail,
      endedReason,
      totalArguments: finalMessages.length,
      role: currentUserDebaterLabel,
      messages: finalMessages.map((msg) => ({
        id: msg.id,
        text: msg.text,
        author: msg.author,
        timestamp: msg.timestamp,
        votes: msg.votes || 0,
        aiScore: msg.aiScore || msg.aiScores?.overall_score || 0,
        aiFeedback: msg.aiFeedback || msg.aiScores?.feedback || "",
        aiScores: msg.aiScores || null,
      })),
    };

    localStorage.setItem(
      historyKey,
      JSON.stringify([historyItem, ...savedHistory])
    );
  };

  const copyRoomLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);

      window.setTimeout(() => {
        setCopied(false);
      }, 1500);
    } catch {
      alert("Could not copy link.");
    }
  };

  const endDebate = () => {
    if (!topicId || !isCreator) return;

    const confirmEnd = window.confirm(
      "Are you sure you want to end this debate for everyone?"
    );

    if (!confirmEnd) return;

    socket.emit("end_debate", {
      debateId: topicId,
      userEmail,
    });
  };

  const leaveRoom = () => {
    if (!topicId || !isDebater) return;

    const confirmLeave = window.confirm(
      "Are you sure you want to leave this debate room?"
    );

    if (!confirmLeave) return;

    stopSpeaking();

    socket.emit("leave_debate_as_debater", {
      debateId: topicId,
      userEmail,
    });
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
      setTranscription("");
      setSpeechBuffer("");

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

  useEffect(() => {
    if (!debate) return;

    if (!debate.startedAt || debaterCount < 2) {
      const durationMinutes = debate.durationMinutes || 1;
      setTimeLeft(durationMinutes * 60);
    }
  }, [debate?.id, debate?.durationMinutes, debate?.startedAt, debaterCount]);

  useEffect(() => {
    if (!topicId) return;

    socket.emit("join_debate", topicId);
    socket.emit("get_debates");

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
        const newText = data.text.trim();

        if (!newText) return;

        setTranscription(newText);

        setSpeechBuffer((previous) => {
          if (!previous.trim()) {
            return newText;
          }

          if (previous.trim().endsWith(newText)) {
            return previous;
          }

          return `${previous.trim()} ${newText}`;
        });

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

    socket.on("debates_update", (updatedDebates: DebateMeta[]) => {
      const updatedRoom = updatedDebates.find(
        (item) => String(item.id) === String(topicId)
      );

      if (updatedRoom) {
        setDebate((previous) => ({
          ...(previous || {}),
          ...updatedRoom,
          debaters: updatedRoom.debaters || previous?.debaters || [],
          spectators: updatedRoom.spectators || previous?.spectators || [],
          startedAt: updatedRoom.startedAt || previous?.startedAt,
          status: updatedRoom.status || previous?.status,
        }));
      }
    });

    socket.on(
      "debate_started",
      (data: {
        debateId: string;
        debate?: DebateMeta;
        startedAt?: string;
        durationMinutes?: number;
      }) => {
        if (String(data.debateId) !== String(topicId)) return;

        setDebate((previous) => ({
          ...(previous || {}),
          ...(data.debate || {}),
          id: previous?.id || data.debateId,
          title: data.debate?.title || previous?.title || "Live Debate",
          description: data.debate?.description || previous?.description || "",
          debaters: data.debate?.debaters || previous?.debaters || [],
          spectators: data.debate?.spectators || previous?.spectators || [],
          durationMinutes:
            data.durationMinutes ||
            data.debate?.durationMinutes ||
            previous?.durationMinutes ||
            1,
          startedAt:
            data.startedAt || data.debate?.startedAt || new Date().toISOString(),
          status: "active",
        }));
      }
    );

    socket.on(
      "timer_update",
      (data: {
        remainingSeconds: number;
        totalSeconds: number;
        isActive: boolean;
      }) => {
        if (typeof data.remainingSeconds === "number") {
          setTimeLeft(data.remainingSeconds);
        }

        if (data.remainingSeconds <= 0) {
          stopSpeaking();
          setError("Debate time is over.");
        }
      }
    );

    socket.on(
      "debate_ended",
      (data: {
        debate?: DebateMeta;
        messages?: DebateMessage[];
        reason?: "manual" | "timeout" | "ended";
      }) => {
        const endedDebate = data.debate || debateRef.current;
        const endedMessages = data.messages || messagesRef.current || [];

        if (endedDebate) {
          saveDebateToHistory(
            endedDebate,
            endedMessages,
            data.reason || "ended"
          );
        }

        stopSpeaking();

        if (data.reason === "timeout") {
          showStatusBanner(
            "Debate time is over. This debate was saved to history.",
            "danger"
          );
        } else {
          showStatusBanner(
            "Debate ended. This debate was saved to history.",
            "success"
          );
        }
      }
    );

    socket.on("left_debate", () => {
      stopSpeaking();
      showStatusBanner("You left the debate room.", "info");
    });

    socket.on("room_error", (message: string) => {
      alert(message);
    });

    socket.on("disconnect", () => {
      setError("Disconnected from server.");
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
      socket.off("debates_update");
      socket.off("debate_started");
      socket.off("timer_update");
      socket.off("debate_ended");
      socket.off("left_debate");
      socket.off("room_error");
      socket.off("disconnect");

      if (bannerTimeoutRef.current) {
        clearTimeout(bannerTimeoutRef.current);
      }

      stopSpeaking();
    };
  }, [navigate, topicId]);

  const getAuthorName = () => {
    if (role === "debater_A") return "Debater A";
    if (role === "debater_B") return "Debater B";
    return "User";
  };

  const sendMessageToDebate = async (text: string) => {
    if (!topicId) return;

    const cleanText = text.trim();

    if (!cleanText) return;

    let messageId = Date.now().toString();
    let aiScore: number | undefined;
    let aiFeedback: string | undefined;
    let aiScores: DebateMessage["aiScores"] | undefined;

    try {
      if (cleanText.length >= 10) {
        const scoringResult = await submitArgument(
          topicId,
          cleanText,
          debate?.title || "",
          "mock"
        );

        messageId = scoringResult?.messageId || messageId;
        aiScores = scoringResult?.scores;

        aiScore = scoringResult?.scores?.overall_score;
        aiFeedback = scoringResult?.scores?.feedback;
      }
    } catch (error) {
      console.error("AI scoring failed:", error);
      aiFeedback = "AI scoring failed, but your argument was still submitted.";
    }

    const message: DebateMessage = {
      id: messageId,
      text: cleanText,
      author: getAuthorName(),
      timestamp: Date.now(),
      votes: 0,
      aiScore,
      aiFeedback,
      aiScores,
    };

    socket.emit("send_message", {
      debateId: topicId,
      message,
    });
  };

  const handleStopSpeaking = () => {
    stopSpeaking();

    const text = speechBuffer.trim() || transcription.trim();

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

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-7xl mx-auto px-4 py-6">
        {statusBanner && (
          <div
            className={`mb-4 rounded-xl border px-4 py-3 text-sm font-medium ${
              statusBanner.type === "danger"
                ? "border-red-200 bg-red-50 text-red-700"
                : statusBanner.type === "success"
                ? "border-green-200 bg-green-50 text-green-700"
                : "border-blue-200 bg-blue-50 text-blue-700"
            }`}
          >
            {statusBanner.message}
          </div>
        )}

        <div className="rounded-3xl border border-border bg-gradient-to-br from-primary/10 via-background to-secondary/40 p-6 mb-6 shadow-sm">
          <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-5">
            <div className="flex items-start gap-4">
              <button
                onClick={() => navigate("/dashboard")}
                className="p-2.5 rounded-xl bg-background border border-border hover:bg-secondary transition"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>

              <div>
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${getStatusStyle()}`}
                  >
                    <Radio size={13} />
                    {timerStatus}
                  </span>

                  {isCreator && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-primary/10 text-primary border border-primary/20">
                      <Crown size={13} />
                      Creator
                    </span>
                  )}

                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-secondary text-secondary-foreground border border-border">
                    {role === "spectator" ? <Eye size={13} /> : <Users size={13} />}
                    {currentUserDebaterLabel}
                  </span>
                </div>

                <h1 className="text-2xl md:text-3xl font-bold">
                  {debate?.title || "Live Debate"}
                </h1>

                <p className="text-sm text-muted-foreground mt-1 max-w-3xl">
                  {debate?.description || "Live 1v1 AI debate room"}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={copyRoomLink}
                className="px-4 py-2 rounded-xl bg-background border border-border hover:bg-secondary font-semibold flex items-center gap-2 transition"
              >
                <Copy className="w-4 h-4" />
                {copied ? "Copied" : "Copy Link"}
              </button>

              {isCreator && (
                <button
                  onClick={endDebate}
                  className="px-4 py-2 rounded-xl bg-red-600 text-white hover:bg-red-700 font-semibold flex items-center gap-2 transition"
                >
                  <Square className="w-4 h-4" />
                  End Debate
                </button>
              )}

              {isDebater && (
                <button
                  onClick={leaveRoom}
                  className="px-4 py-2 rounded-xl bg-secondary hover:bg-secondary/80 font-semibold flex items-center gap-2 transition"
                >
                  <LogOut className="w-4 h-4" />
                  Leave Room
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <div className="card-base p-4">
            <p className="text-sm text-muted-foreground mb-1">Timer</p>
            <div
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border font-bold ${getTimerStyle()}`}
            >
              <Timer className="w-4 h-4" />
              {formatTime(timeLeft)}
            </div>
          </div>

          <div className="card-base p-4">
            <p className="text-sm text-muted-foreground mb-1">Debaters</p>
            <p className="text-2xl font-bold">{debaterCount}/2</p>
          </div>

          <div className="card-base p-4">
            <p className="text-sm text-muted-foreground mb-1">Spectators</p>
            <p className="text-2xl font-bold">{spectators.length}</p>
          </div>

          <div className="card-base p-4">
            <p className="text-sm text-muted-foreground mb-1">Arguments</p>
            <p className="text-2xl font-bold">{messages.length}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="xl:col-span-2 space-y-6">
            <div className="grid md:grid-cols-2 gap-4">
              <div className="card-base p-5">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="font-bold">Debater A</h3>
                  <span className="text-xs px-2 py-1 rounded-full bg-primary/10 text-primary">
                    {debaters[0] ? "Joined" : "Empty"}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground truncate">
                  {debaters[0] || "Waiting for first debater"}
                </p>
              </div>

              <div className="card-base p-5">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="font-bold">Debater B</h3>
                  <span
                    className={`text-xs px-2 py-1 rounded-full ${
                      debaters[1]
                        ? "bg-primary/10 text-primary"
                        : "bg-yellow-100 text-yellow-700"
                    }`}
                  >
                    {debaters[1] ? "Joined" : "Waiting"}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground truncate">
                  {debaters[1] || "Waiting for second debater"}
                </p>
              </div>
            </div>

            <div className="card-base p-6">
              <div className="flex items-center gap-2 mb-5">
                <MessageSquare className="w-5 h-5 text-primary" />
                <h2 className="text-xl font-bold">Argument Panel</h2>
              </div>

              {role === "spectator" ? (
                <div className="rounded-2xl border border-border bg-secondary/40 p-8 text-center">
                  <Eye className="w-10 h-10 mx-auto mb-3 text-muted-foreground" />
                  <h3 className="font-bold mb-1">Spectator Mode</h3>
                  <p className="text-muted-foreground">
                    You can watch the debate and vote on arguments, but you
                    cannot send arguments.
                  </p>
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

                  <div className="space-y-4">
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

                    <div className="flex flex-col md:flex-row gap-3">
                      <button
                        onClick={sendTextArgument}
                        disabled={
                          waitingForOpponent ||
                          debateEnded ||
                          !textArgument.trim()
                        }
                        className="btn-primary flex-1 py-3 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <Send className="w-4 h-4" />
                        Send Text Argument
                      </button>

                      <button
                        onClick={
                          isRecording ? handleStopSpeaking : startSpeaking
                        }
                        disabled={waitingForOpponent || debateEnded}
                        className={`px-6 py-3 rounded-xl font-semibold flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed transition ${
                          isRecording
                            ? "bg-red-600 text-white hover:bg-red-700"
                            : "bg-secondary hover:bg-secondary/80"
                        }`}
                      >
                        {isRecording ? (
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
                    </div>

                    <div className="rounded-2xl border border-border bg-secondary/40 p-4">
                      <div className="flex items-center justify-between gap-3 mb-3">
                        <div className="flex items-center gap-2">
                          <Activity className="w-4 h-4 text-primary" />
                          <p className="font-semibold text-sm">
                            Live Speech Capture
                          </p>
                        </div>

                        <VoiceVisualizer level={level} active={isRecording} />
                      </div>

                      <div className="min-h-[90px] rounded-xl bg-background p-4 text-sm text-muted-foreground">
                        {speechBuffer ||
                          transcription ||
                          "Speech transcription will appear here..."}
                      </div>
                    </div>

                    {error && (
                      <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 text-red-700 p-3 text-sm">
                        <AlertCircle className="w-4 h-4 mt-0.5" />
                        <span>{error}</span>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="card-base p-4 max-h-[78vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold">Debate Transcript</h2>
              <span className="text-xs px-2 py-1 rounded-full bg-secondary text-muted-foreground">
                {messages.length} items
              </span>
            </div>

            {messages.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border p-6 text-center text-muted-foreground text-sm">
                No arguments yet. Once debaters speak or type, transcripts will
                appear here.
              </div>
            ) : (
              <div className="space-y-3">
                {messages.map((msg) => {
                  const isDebaterA = msg.author === "Debater A";

                  return (
                    <div
                      key={msg.id}
                      className={`p-4 rounded-2xl border ${
                        isDebaterA
                          ? "bg-primary/5 border-primary/15"
                          : "bg-secondary/60 border-border"
                      }`}
                    >
                      <div className="flex justify-between items-start gap-3 mb-2">
                        <div>
                          <span className="text-sm font-bold">
                            {msg.author}
                          </span>
                          <p className="text-xs text-muted-foreground">
                            {new Date(msg.timestamp).toLocaleTimeString()}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => voteMessage(msg.id, 1)}
                            className="p-1.5 rounded-lg bg-green-100 text-green-700 hover:bg-green-200"
                          >
                            <ThumbsUp className="w-4 h-4" />
                          </button>

                          <span className="text-sm font-semibold w-6 text-center">
                            {msg.votes}
                          </span>

                          <button
                            onClick={() => voteMessage(msg.id, -1)}
                            className="p-1.5 rounded-lg bg-red-100 text-red-700 hover:bg-red-200"
                          >
                            <ThumbsDown className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <p className="text-sm leading-relaxed">{msg.text}</p>

                      {msg.aiScore !== undefined && (
                        <div className="mt-3 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
                          <p className="font-semibold">AI Score: {Math.round(msg.aiScore)}/100</p>

                          {msg.aiScores && (
                            <div className="grid grid-cols-2 gap-2 mt-2 text-xs">
                              <span>Logic: {msg.aiScores.logic_score ?? 0}</span>
                              <span>Evidence: {msg.aiScores.evidence_score ?? 0}</span>
                              <span>Tone: {msg.aiScores.tone_score ?? 0}</span>
                              <span>Persuasive: {msg.aiScores.persuasiveness_score ?? 0}</span>
                            </div>
                          )}

                          {msg.aiFeedback && <p className="mt-2">{msg.aiFeedback}</p>}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default DebateRoom;
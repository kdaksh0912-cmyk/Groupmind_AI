import { useEffect, useState } from "react";
import {
  Calendar,
  Trophy,
  XCircle,
  Target,
  ChevronRight,
  History,
  BarChart3,
  MessageSquare,
  Clock,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import HistoryDetail from "./HistoryDetail";
import { getCurrentUser } from "@/lib/authService";

interface DebateHistory {
  id: string;
  topic: string;
  date: string;
  result: "Won" | "Lost" | "Practice";
  opponent: string;
  finalScore: number;
  rounds: {
    name: string;
    scoreA: number;
    scoreB: number;
  }[];
  aiScores: {
    logic: number;
    evidence: number;
    tone: number;
    persuasiveness: number;
  };
  userEmail?: string;
  endedReason?: "manual" | "timeout" | "ended";
  totalArguments?: number;
  role?: "Debater A" | "Debater B" | "Spectator";
  messages?: {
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
    } | null;
  }[];
}

const HistoryList = () => {
  const [selectedDebate, setSelectedDebate] = useState<DebateHistory | null>(
    null
  );
  const [history, setHistory] = useState<DebateHistory[]>([]);
  const [searchTerm, setSearchTerm] = useState("");

  const currentUser = getCurrentUser();
  const userEmail = currentUser?.email || "";

  const loadHistory = () => {
    const savedHistory: DebateHistory[] = JSON.parse(
      localStorage.getItem(`history_${userEmail}`) || "[]"
    );

    savedHistory.sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );

    setHistory(savedHistory);
  };

  useEffect(() => {
    loadHistory();
  }, [userEmail]);

  const getResultIcon = (result: string) => {
    switch (result) {
      case "Won":
        return <Trophy className="w-4 h-4" />;
      case "Lost":
        return <XCircle className="w-4 h-4" />;
      default:
        return <Target className="w-4 h-4" />;
    }
  };

  const getResultStyle = (result: string) => {
    switch (result) {
      case "Won":
        return "bg-green-100 text-green-700 border-green-200";
      case "Lost":
        return "bg-red-100 text-red-700 border-red-200";
      default:
        return "bg-secondary text-muted-foreground border-border";
    }
  };

  const getReasonStyle = (reason?: string) => {
    if (reason === "timeout") {
      return "bg-red-100 text-red-700 border-red-200";
    }

    if (reason === "manual") {
      return "bg-blue-100 text-blue-700 border-blue-200";
    }

    return "bg-secondary text-muted-foreground border-border";
  };

  const getReasonLabel = (reason?: string) => {
    if (reason === "timeout") return "Timed Out";
    if (reason === "manual") return "Ended Manually";
    return "Completed";
  };

  const formatDate = (dateString: string) => {
    const parsedDate = new Date(dateString);

    if (Number.isNaN(parsedDate.getTime())) {
      return "Unknown date";
    }

    return parsedDate.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

  const formatTime = (dateString: string) => {
    const parsedDate = new Date(dateString);

    if (Number.isNaN(parsedDate.getTime())) {
      return "--:--";
    }

    return parsedDate.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const clearHistory = () => {
    const confirmClear = window.confirm(
      "Are you sure you want to clear your debate history?"
    );

    if (!confirmClear) return;

    localStorage.removeItem(`history_${userEmail}`);
    setHistory([]);
  };

  const filteredHistory = history.filter((debate) => {
    const search = searchTerm.toLowerCase();

    return (
      debate.topic.toLowerCase().includes(search) ||
      debate.opponent.toLowerCase().includes(search) ||
      debate.result.toLowerCase().includes(search)
    );
  });

  const totalDebates = history.length;
  const wins = history.filter((d) => d.result === "Won").length;
  const losses = history.filter((d) => d.result === "Lost").length;
  const practice = history.filter((d) => d.result === "Practice").length;
  const completedDebates = history.filter((d) => d.result !== "Practice").length;

  const winRate =
    completedDebates > 0 ? Math.round((wins / completedDebates) * 100) : 0;

  const avgScore =
    history.length > 0
      ? Math.round(
          history.reduce((acc, debate) => acc + (debate.finalScore || 0), 0) /
            history.length
        )
      : 0;

  const totalScore = history.reduce(
    (acc, debate) => acc + (debate.finalScore || 0),
    0
  );

  if (selectedDebate) {
    return (
      <HistoryDetail
        debate={selectedDebate}
        onBack={() => setSelectedDebate(null)}
      />
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="relative overflow-hidden rounded-3xl border border-border bg-gradient-to-br from-primary/15 via-background to-secondary/40 p-8 mb-8 shadow-sm">
          <div className="absolute -top-20 -right-20 h-56 w-56 rounded-full bg-primary/20 blur-3xl" />
          <div className="absolute -bottom-24 -left-24 h-56 w-56 rounded-full bg-purple-500/10 blur-3xl" />

          <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-background/80 border border-border text-sm text-muted-foreground mb-4">
                <Sparkles size={15} />
                Performance archive
              </div>

              <h1 className="font-display text-3xl md:text-4xl font-bold mb-2">
                Debate History
              </h1>

              <p className="text-muted-foreground max-w-2xl">
                Review your completed debates, final scores, and performance
                history from timed-out or manually ended rooms.
              </p>
            </div>

            {history.length > 0 && (
              <button
                onClick={clearHistory}
                className="px-4 py-3 rounded-xl bg-red-100 text-red-600 hover:bg-red-200 font-semibold flex items-center justify-center gap-2 transition"
              >
                <Trash2 size={18} />
                Clear History
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
          <div className="card-base p-5">
            <p className="text-sm text-muted-foreground mb-1">Total Debates</p>
            <p className="text-3xl font-bold">{totalDebates}</p>
          </div>

          <div className="card-base p-5">
            <p className="text-sm text-muted-foreground mb-1">Wins</p>
            <p className="text-3xl font-bold text-green-600">{wins}</p>
          </div>

          <div className="card-base p-5">
            <p className="text-sm text-muted-foreground mb-1">Losses</p>
            <p className="text-3xl font-bold text-red-600">{losses}</p>
          </div>

          <div className="card-base p-5">
            <p className="text-sm text-muted-foreground mb-1">Win Rate</p>
            <p className="text-3xl font-bold">{winRate}%</p>
          </div>

          <div className="card-base p-5">
            <p className="text-sm text-muted-foreground mb-1">Total Score</p>
            <p className="text-3xl font-bold">{totalScore}</p>
          </div>
        </div>

        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
          <div>
            <h2 className="text-2xl font-bold">Past Debates</h2>
            <p className="text-muted-foreground text-sm">
              {practice} practice debates saved so far.
            </p>
          </div>

          <div className="relative w-full md:w-80">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search history..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="input-base pl-10"
            />
          </div>
        </div>

        {history.length === 0 ? (
          <div className="card-base p-12 text-center">
            <div className="mx-auto mb-4 h-16 w-16 rounded-2xl bg-primary/10 flex items-center justify-center">
              <History className="w-8 h-8 text-primary" />
            </div>

            <h3 className="text-xl font-bold mb-2">No debate history yet</h3>

            <p className="text-muted-foreground max-w-md mx-auto">
              Create or join a debate. Once the debate ends or times out, it
              will automatically appear here.
            </p>
          </div>
        ) : filteredHistory.length === 0 ? (
          <div className="card-base p-10 text-center text-muted-foreground">
            No history items match your search.
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-5">
            {filteredHistory.map((debate, index) => (
              <button
                key={debate.id}
                onClick={() => setSelectedDebate(debate)}
                className="card-base p-5 text-left hover:-translate-y-1 hover:shadow-xl transition-all duration-300 animate-fade-in"
                style={{ animationDelay: `${index * 0.05}s` }}
              >
                <div className="flex items-start justify-between gap-4 mb-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-3">
                      <div
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${getResultStyle(
                          debate.result
                        )}`}
                      >
                        {getResultIcon(debate.result)}
                        {debate.result}
                      </div>

                      <div
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${getReasonStyle(
                          debate.endedReason
                        )}`}
                      >
                        <Clock className="w-3.5 h-3.5" />
                        {getReasonLabel(debate.endedReason)}
                      </div>
                    </div>

                    <h3 className="text-xl font-bold mb-2 line-clamp-2">
                      {debate.topic}
                    </h3>

                    <p className="text-sm text-muted-foreground">
                      vs {debate.opponent || "Another Debater"}
                    </p>
                  </div>

                  <ChevronRight className="w-5 h-5 text-muted-foreground shrink-0 mt-1" />
                </div>

                <div className="grid grid-cols-2 gap-3 mb-4">
                  <div className="rounded-xl bg-secondary/70 p-3">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
                      <Calendar className="w-3.5 h-3.5" />
                      Date
                    </div>
                    <p className="text-sm font-bold">{formatDate(debate.date)}</p>
                  </div>

                  <div className="rounded-xl bg-secondary/70 p-3">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
                      <Clock className="w-3.5 h-3.5" />
                      Time
                    </div>
                    <p className="text-sm font-bold">{formatTime(debate.date)}</p>
                  </div>

                  <div className="rounded-xl bg-secondary/70 p-3">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
                      <BarChart3 className="w-3.5 h-3.5" />
                      Score
                    </div>
                    <p className="text-sm font-bold">{debate.finalScore || 0}</p>
                  </div>

                  <div className="rounded-xl bg-secondary/70 p-3">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
                      <MessageSquare className="w-3.5 h-3.5" />
                      Arguments
                    </div>
                    <p className="text-sm font-bold">
                      {debate.totalArguments ?? "N/A"}
                    </p>
                  </div>
                </div>

                <div className="pt-4 border-t border-border flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">
                    {debate.role || "Participant"}
                  </span>

                  <span className="font-semibold text-primary">
                    View Details
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}

        {history.length > 0 && (
          <div className="mt-8 rounded-2xl border border-border bg-secondary/40 p-5">
            <p className="text-sm text-muted-foreground">
              Avg Score: <span className="font-semibold">{avgScore}</span> ·
              Completed Results:{" "}
              <span className="font-semibold">{completedDebates}</span> ·
              Practice Sessions: <span className="font-semibold">{practice}</span>
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default HistoryList;
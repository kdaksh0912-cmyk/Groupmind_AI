import { useEffect, useState } from "react";
import { Calendar, Trophy, XCircle, Target, ChevronRight } from "lucide-react";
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
}

interface StoredDebate {
  id: string;
  title: string;
  description: string;
  createdBy: string;
  debaters: string[];
  spectators: string[];
  createdAt?: string;
}

const HistoryList = () => {
  const [selectedDebate, setSelectedDebate] = useState<DebateHistory | null>(
    null
  );
  const [history, setHistory] = useState<DebateHistory[]>([]);

  const currentUser = getCurrentUser();
  const userEmail = currentUser?.email || "";

  useEffect(() => {
    const savedHistory: DebateHistory[] = JSON.parse(
      localStorage.getItem(`history_${userEmail}`) || "[]"
    );

    const savedRooms: StoredDebate[] = JSON.parse(
      localStorage.getItem("groupmind_debates") || "[]"
    );

    const userRooms = savedRooms.filter(
      (room) =>
        room.createdBy === userEmail ||
        room.debaters.includes(userEmail) ||
        room.spectators.includes(userEmail)
    );

    const roomHistory: DebateHistory[] = userRooms.map((room) => {
      const isCreator = room.createdBy === userEmail;
      const isDebater = room.debaters.includes(userEmail);

      return {
        id: room.id,
        topic: room.title,
        date: room.createdAt || new Date(Number(room.id)).toISOString(),
        result: isDebater ? "Practice" : "Practice",
        opponent:
          room.debaters.length >= 2
            ? "Another Debater"
            : isCreator
            ? "Waiting for opponent"
            : "Spectator Mode",
        finalScore: 0,
        rounds: [
          { name: "Opening", scoreA: 0, scoreB: 0 },
          { name: "Rebuttal", scoreA: 0, scoreB: 0 },
          { name: "Closing", scoreA: 0, scoreB: 0 },
        ],
        aiScores: {
          logic: 0,
          evidence: 0,
          tone: 0,
          persuasiveness: 0,
        },
        userEmail,
      };
    });

    const combinedHistory = [...savedHistory];

    roomHistory.forEach((roomItem) => {
      const alreadyExists = combinedHistory.some(
        (item) => item.id === roomItem.id
      );

      if (!alreadyExists) {
        combinedHistory.push(roomItem);
      }
    });

    combinedHistory.sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );

    setHistory(combinedHistory);
  }, [userEmail]);

  const getResultIcon = (result: string) => {
    switch (result) {
      case "Won":
        return <Trophy className="w-4 h-4 text-success" />;
      case "Lost":
        return <XCircle className="w-4 h-4 text-destructive" />;
      default:
        return <Target className="w-4 h-4 text-muted-foreground" />;
    }
  };

  const getResultStyle = (result: string) => {
    switch (result) {
      case "Won":
        return "bg-success/10 text-success border-success/20";
      case "Lost":
        return "bg-destructive/10 text-destructive border-destructive/20";
      default:
        return "bg-muted text-muted-foreground border-border";
    }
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

  const totalDebates = history.length;
  const wins = history.filter((d) => d.result === "Won").length;
  const completedDebates = history.filter((d) => d.result !== "Practice").length;

  const winRate =
    completedDebates > 0 ? Math.round((wins / completedDebates) * 100) : 0;

  const avgScore =
    history.length > 0
      ? Math.round(
          history.reduce((acc, debate) => acc + debate.finalScore, 0) /
            history.length
        )
      : 0;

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
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8 animate-fade-in">
          <h1 className="font-display text-3xl font-bold">Debate History</h1>
          <p className="text-muted-foreground mt-1">
            Review your past debates and performance
          </p>
        </div>

        {/* Stats Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
          {[
            { label: "Total Debates", value: totalDebates },
            { label: "Wins", value: wins },
            { label: "Win Rate", value: `${winRate}%` },
            { label: "Avg Score", value: avgScore },
          ].map((stat, index) => (
            <div
              key={stat.label}
              className="card-base p-4 text-center animate-slide-up"
              style={{ animationDelay: `${index * 0.1}s` }}
            >
              <p className="text-2xl font-display font-bold gradient-text">
                {stat.value}
              </p>
              <p className="text-sm text-muted-foreground">{stat.label}</p>
            </div>
          ))}
        </div>

        {/* History List */}
        <div className="card-base overflow-hidden">
          <div className="p-4 border-b border-border">
            <h2 className="font-display font-semibold">Past Debates</h2>
          </div>

          {history.length === 0 ? (
            <div className="p-8 text-center text-muted-foreground">
              No debate history yet. Create or join a debate to see it here.
            </div>
          ) : (
            <div className="divide-y divide-border">
              {history.map((debate, index) => (
                <button
                  key={debate.id}
                  onClick={() => setSelectedDebate(debate)}
                  className="w-full flex items-center gap-4 p-4 text-left transition-colors hover:bg-secondary/50 animate-fade-in"
                  style={{ animationDelay: `${index * 0.05}s` }}
                >
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold truncate mb-1">
                      {debate.topic}
                    </h3>

                    <div className="flex items-center gap-3 text-sm text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" />
                        {formatDate(debate.date)}
                      </span>

                      <span>vs {debate.opponent}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div
                      className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-medium border ${getResultStyle(
                        debate.result
                      )}`}
                    >
                      {getResultIcon(debate.result)}
                      {debate.result}
                    </div>

                    <ChevronRight className="w-5 h-5 text-muted-foreground" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default HistoryList;
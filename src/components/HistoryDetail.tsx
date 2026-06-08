import {
  ArrowLeft,
  Calendar,
  Trophy,
  XCircle,
  Target,
  Brain,
  FileText,
  Heart,
  Clock,
  BarChart3,
  MessageSquare,
  User,
  Sparkles,
} from "lucide-react";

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
}

interface HistoryDetailProps {
  debate: DebateHistory;
  onBack: () => void;
}

const HistoryDetail = ({ debate, onBack }: HistoryDetailProps) => {
  const getResultIcon = (result: string) => {
    switch (result) {
      case "Won":
        return <Trophy className="w-5 h-5" />;
      case "Lost":
        return <XCircle className="w-5 h-5" />;
      default:
        return <Target className="w-5 h-5" />;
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

  const getReasonLabel = (reason?: string) => {
    if (reason === "timeout") return "Timed Out";
    if (reason === "manual") return "Ended Manually";
    return "Completed";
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

  const formatDate = (dateString: string) => {
    const parsedDate = new Date(dateString);

    if (Number.isNaN(parsedDate.getTime())) {
      return "Unknown date";
    }

    return parsedDate.toLocaleDateString("en-US", {
      weekday: "long",
      month: "long",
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

  const safeScore = (score: number | undefined) => {
    if (typeof score !== "number" || Number.isNaN(score)) return 0;
    return Math.max(0, Math.min(100, score));
  };

  const scoreCategories = [
    {
      key: "logic",
      label: "Logic",
      icon: Brain,
      description: "How clearly the argument was structured.",
    },
    {
      key: "evidence",
      label: "Evidence",
      icon: FileText,
      description: "How well claims were supported.",
    },
    {
      key: "tone",
      label: "Tone",
      icon: Heart,
      description: "How respectful and confident the delivery felt.",
    },
    {
      key: "persuasiveness",
      label: "Persuasiveness",
      icon: Target,
      description: "How convincing the overall argument was.",
    },
  ];

  const totalRoundScore = debate.rounds.reduce(
    (total, round) => total + (round.scoreA || 0),
    0
  );

  const opponentRoundScore = debate.rounds.reduce(
    (total, round) => total + (round.scoreB || 0),
    0
  );

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <button
          onClick={onBack}
          className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to History
        </button>

        <div className="relative overflow-hidden rounded-3xl border border-border bg-gradient-to-br from-primary/15 via-background to-secondary/40 p-8 mb-8 shadow-sm">
          <div className="absolute -top-20 -right-20 h-56 w-56 rounded-full bg-primary/20 blur-3xl" />
          <div className="absolute -bottom-24 -left-24 h-56 w-56 rounded-full bg-purple-500/10 blur-3xl" />

          <div className="relative flex flex-col lg:flex-row lg:items-start lg:justify-between gap-6">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-4">
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${getResultStyle(
                    debate.result
                  )}`}
                >
                  {getResultIcon(debate.result)}
                  {debate.result}
                </span>

                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${getReasonStyle(
                    debate.endedReason
                  )}`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  {getReasonLabel(debate.endedReason)}
                </span>

                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-background/80 text-muted-foreground border border-border">
                  <User className="w-3.5 h-3.5" />
                  {debate.role || "Participant"}
                </span>
              </div>

              <h1 className="font-display text-3xl md:text-4xl font-bold mb-3">
                {debate.topic}
              </h1>

              <div className="flex flex-wrap items-center gap-4 text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <Calendar className="w-4 h-4" />
                  {formatDate(debate.date)}
                </span>

                <span className="flex items-center gap-1.5">
                  <Clock className="w-4 h-4" />
                  {formatTime(debate.date)}
                </span>

                <span>vs {debate.opponent || "Another Debater"}</span>
              </div>
            </div>

            <div className="rounded-3xl bg-background/80 border border-border p-6 text-center min-w-[180px]">
              <p className="text-sm text-muted-foreground mb-2">Final Score</p>
              <p className="font-display text-5xl font-bold gradient-text">
                {debate.finalScore || 0}
              </p>
              <p className="text-muted-foreground mt-1">total points</p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <div className="card-base p-5">
            <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
              <BarChart3 className="w-4 h-4" />
              Your Round Score
            </div>
            <p className="text-3xl font-bold">{totalRoundScore}</p>
          </div>

          <div className="card-base p-5">
            <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
              <Target className="w-4 h-4" />
              Opponent Score
            </div>
            <p className="text-3xl font-bold">{opponentRoundScore}</p>
          </div>

          <div className="card-base p-5">
            <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
              <MessageSquare className="w-4 h-4" />
              Arguments
            </div>
            <p className="text-3xl font-bold">
              {debate.totalArguments ?? "N/A"}
            </p>
          </div>

          <div className="card-base p-5">
            <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
              <Sparkles className="w-4 h-4" />
              AI Avg
            </div>
            <p className="text-3xl font-bold">
              {Math.round(
                (safeScore(debate.aiScores.logic) +
                  safeScore(debate.aiScores.evidence) +
                  safeScore(debate.aiScores.tone) +
                  safeScore(debate.aiScores.persuasiveness)) /
                  4
              )}
            </p>
          </div>
        </div>

        <div className="grid lg:grid-cols-2 gap-8">
          <div className="card-base overflow-hidden">
            <div className="p-5 border-b border-border">
              <h2 className="font-display font-semibold text-xl">
                Round Summary
              </h2>
              <p className="text-sm text-muted-foreground mt-1">
                Breakdown of debate rounds and scoring.
              </p>
            </div>

            <div className="divide-y divide-border">
              {debate.rounds.map((round, index) => {
                const userWonRound = round.scoreA > round.scoreB;
                const userLostRound = round.scoreA < round.scoreB;

                return (
                  <div key={index} className="p-5">
                    <div className="flex items-center justify-between gap-4 mb-4">
                      <div>
                        <h3 className="font-bold">{round.name}</h3>
                        <p className="text-sm text-muted-foreground">
                          Round {index + 1}
                        </p>
                      </div>

                      <span
                        className={`px-3 py-1 rounded-full text-xs font-semibold ${
                          userWonRound
                            ? "bg-green-100 text-green-700"
                            : userLostRound
                            ? "bg-red-100 text-red-700"
                            : "bg-secondary text-muted-foreground"
                        }`}
                      >
                        {userWonRound
                          ? "Won Round"
                          : userLostRound
                          ? "Lost Round"
                          : "Tied"}
                      </span>
                    </div>

                    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
                      <div className="rounded-2xl bg-secondary/70 p-4 text-center">
                        <p className="text-xs text-muted-foreground mb-1">
                          You
                        </p>
                        <p className="text-2xl font-bold">
                          {round.scoreA || 0}
                        </p>
                      </div>

                      <span className="text-muted-foreground font-semibold">
                        vs
                      </span>

                      <div className="rounded-2xl bg-secondary/70 p-4 text-center">
                        <p className="text-xs text-muted-foreground mb-1">
                          Opponent
                        </p>
                        <p className="text-2xl font-bold">
                          {round.scoreB || 0}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="card-base p-6">
            <h2 className="font-display font-semibold text-xl mb-2">
              AI Score Breakdown
            </h2>

            <p className="text-sm text-muted-foreground mb-6">
              Category-level review of your debate performance.
            </p>

            <div className="space-y-6">
              {scoreCategories.map((category) => {
                const Icon = category.icon;
                const score = safeScore(
                  debate.aiScores[
                    category.key as keyof typeof debate.aiScores
                  ]
                );

                return (
                  <div key={category.key} className="space-y-2">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-start gap-3">
                        <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                          <Icon className="w-5 h-5" />
                        </div>

                        <div>
                          <p className="font-bold">{category.label}</p>
                          <p className="text-xs text-muted-foreground">
                            {category.description}
                          </p>
                        </div>
                      </div>

                      <span className="font-display text-xl font-bold">
                        {score}
                      </span>
                    </div>

                    <div className="h-3 rounded-full bg-secondary overflow-hidden">
                      <div
                        className="h-full rounded-full bg-primary transition-all"
                        style={{ width: `${score}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="mt-8 rounded-2xl border border-border bg-secondary/40 p-5">
          <p className="text-sm text-muted-foreground">
            This page currently shows saved summary data. Later, we can also
            save the full transcript messages into history and show the actual
            argument-by-argument debate here.
          </p>
        </div>
      </div>
    </div>
  );
};

export default HistoryDetail;
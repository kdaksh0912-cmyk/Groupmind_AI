import { useEffect, useState } from "react";
import {
  Trophy,
  Medal,
  Award,
  ChevronDown,
  Sparkles,
  Users,
  BarChart3,
  Target,
  Search,
  Crown,
} from "lucide-react";

interface StoredUser {
  name: string;
  email: string;
  password?: string;
}

interface UserStats {
  score?: number;
  points?: number;
  debates?: number;
  wins?: number;
  losses?: number;
}

interface DebateHistory {
  id: string;
  topic: string;
  date: string;
  result: "Won" | "Lost" | "Practice";
  finalScore: number;
  userEmail?: string;
}

interface LeaderboardEntry {
  rank: number;
  name: string;
  email: string;
  score: number;
  debates: number;
  wins: number;
  losses: number;
  practice: number;
  winRate: number;
}

const Leaderboard = () => {
  const [filter, setFilter] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);

  const isWithinFilter = (dateString: string) => {
    if (filter === "all") return true;

    const date = new Date(dateString);

    if (Number.isNaN(date.getTime())) return false;

    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffDays = diffMs / (1000 * 60 * 60 * 24);

    if (filter === "week") return diffDays <= 7;
    if (filter === "month") return diffDays <= 30;

    return true;
  };

  useEffect(() => {
    const users: StoredUser[] = JSON.parse(
      localStorage.getItem("users") || "[]"
    );

    const entries: LeaderboardEntry[] = users
      .map((user) => {
        const savedStats: UserStats = JSON.parse(
          localStorage.getItem(`stats_${user.email}`) || "{}"
        );

        const history: DebateHistory[] = JSON.parse(
          localStorage.getItem(`history_${user.email}`) || "[]"
        );

        const filteredHistory = history.filter((item) =>
          isWithinFilter(item.date)
        );

        const historyScore = filteredHistory.reduce(
          (total, item) => total + (item.finalScore || 0),
          0
        );

        const historyWins = filteredHistory.filter(
          (item) => item.result === "Won"
        ).length;

        const historyLosses = filteredHistory.filter(
          (item) => item.result === "Lost"
        ).length;

        const historyPractice = filteredHistory.filter(
          (item) => item.result === "Practice"
        ).length;

        const historyDebates = filteredHistory.length;

        const manualScore = savedStats.points ?? savedStats.score ?? 0;
        const manualDebates = savedStats.debates ?? 0;
        const manualWins = savedStats.wins ?? 0;
        const manualLosses = savedStats.losses ?? 0;

        const score = historyScore + manualScore;
        const debates = historyDebates + manualDebates;
        const wins = historyWins + manualWins;
        const losses = historyLosses + manualLosses;
        const practice = historyPractice;

        const completedDebates = wins + losses;

        const winRate =
          completedDebates > 0
            ? Math.round((wins / completedDebates) * 100)
            : 0;

        return {
          rank: 0,
          name: user.name || user.email,
          email: user.email,
          score,
          debates,
          wins,
          losses,
          practice,
          winRate,
        };
      })
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        if (b.winRate !== a.winRate) return b.winRate - a.winRate;
        return b.debates - a.debates;
      })
      .map((entry, index) => ({
        ...entry,
        rank: index + 1,
      }));

    setLeaderboard(entries);
  }, [filter]);

  const filteredLeaderboard = leaderboard.filter((entry) => {
    const search = searchTerm.toLowerCase();

    return (
      entry.name.toLowerCase().includes(search) ||
      entry.email.toLowerCase().includes(search)
    );
  });

  const getRankIcon = (rank: number) => {
    switch (rank) {
      case 1:
        return <Trophy className="w-5 h-5 text-yellow-500" />;
      case 2:
        return <Medal className="w-5 h-5 text-gray-400" />;
      case 3:
        return <Award className="w-5 h-5 text-amber-600" />;
      default:
        return (
          <span className="w-8 h-8 rounded-xl bg-secondary flex items-center justify-center text-sm font-semibold text-muted-foreground">
            {rank}
          </span>
        );
    }
  };

  const getRankStyle = (rank: number) => {
    switch (rank) {
      case 1:
        return "bg-gradient-to-r from-yellow-50 to-amber-50 border-yellow-200";
      case 2:
        return "bg-gradient-to-r from-gray-50 to-slate-50 border-gray-200";
      case 3:
        return "bg-gradient-to-r from-amber-50 to-orange-50 border-amber-200";
      default:
        return "bg-card border-border";
    }
  };

  const topFirst = leaderboard[0];
  const topSecond = leaderboard[1];
  const topThird = leaderboard[2];

  const totalUsers = leaderboard.length;
  const totalDebates = leaderboard.reduce(
    (total, entry) => total + entry.debates,
    0
  );
  const totalPoints = leaderboard.reduce(
    (total, entry) => total + entry.score,
    0
  );
  const averageWinRate =
    leaderboard.length > 0
      ? Math.round(
          leaderboard.reduce((total, entry) => total + entry.winRate, 0) /
            leaderboard.length
        )
      : 0;

  const podiumCard = (
    entry: LeaderboardEntry | undefined,
    place: "1st" | "2nd" | "3rd"
  ) => {
    const isFirst = place === "1st";
    const isSecond = place === "2nd";

    return (
      <div
        className={`card-base p-5 text-center ${
          isFirst
            ? "bg-gradient-to-b from-yellow-50 to-card border-yellow-200 scale-105"
            : isSecond
            ? "mt-8"
            : "mt-8"
        }`}
      >
        <div
          className={`w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-3 ${
            isFirst
              ? "bg-gradient-to-br from-yellow-400 to-amber-500"
              : place === "2nd"
              ? "bg-gradient-to-br from-gray-200 to-gray-300"
              : "bg-gradient-to-br from-amber-200 to-orange-300"
          }`}
        >
          {place === "1st" ? (
            <Trophy className="w-8 h-8 text-white" />
          ) : place === "2nd" ? (
            <Medal className="w-7 h-7 text-gray-600" />
          ) : (
            <Award className="w-7 h-7 text-amber-700" />
          )}
        </div>

        <h3 className="font-bold truncate">{entry ? entry.name : "-"}</h3>

        <p
          className={`font-display font-bold ${
            isFirst ? "text-3xl gradient-text" : "text-2xl text-muted-foreground"
          }`}
        >
          {entry ? entry.score.toLocaleString() : "0"}
        </p>

        <p className="text-xs text-muted-foreground mb-3">{place} Place</p>

        {entry && (
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg bg-background/70 p-2">
              <p className="font-bold">{entry.debates}</p>
              <p className="text-muted-foreground">Debates</p>
            </div>

            <div className="rounded-lg bg-background/70 p-2">
              <p className="font-bold">{entry.winRate}%</p>
              <p className="text-muted-foreground">Win Rate</p>
            </div>
          </div>
        )}
      </div>
    );
  };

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
                Competitive ranking board
              </div>

              <h1 className="font-display text-3xl md:text-4xl font-bold mb-2">
                Leaderboard
              </h1>

              <p className="text-muted-foreground max-w-2xl">
                Top debaters ranked by saved debate score, activity, and win
                rate.
              </p>
            </div>

            <div className="relative w-full lg:w-56">
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                className="input-base pr-10 appearance-none cursor-pointer"
              >
                <option value="all">All Debates</option>
                <option value="week">This Week</option>
                <option value="month">This Month</option>
              </select>

              <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <div className="card-base p-5">
            <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
              <Users className="w-4 h-4" />
              Users
            </div>
            <p className="text-3xl font-bold">{totalUsers}</p>
          </div>

          <div className="card-base p-5">
            <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
              <Target className="w-4 h-4" />
              Total Debates
            </div>
            <p className="text-3xl font-bold">{totalDebates}</p>
          </div>

          <div className="card-base p-5">
            <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
              <BarChart3 className="w-4 h-4" />
              Total Points
            </div>
            <p className="text-3xl font-bold">{totalPoints}</p>
          </div>

          <div className="card-base p-5">
            <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
              <Trophy className="w-4 h-4" />
              Avg Win Rate
            </div>
            <p className="text-3xl font-bold">{averageWinRate}%</p>
          </div>
        </div>

        {leaderboard.length === 0 ? (
          <div className="card-base p-12 text-center">
            <div className="mx-auto mb-4 h-16 w-16 rounded-2xl bg-primary/10 flex items-center justify-center">
              <Trophy className="w-8 h-8 text-primary" />
            </div>

            <h3 className="text-xl font-bold mb-2">No users found yet</h3>

            <p className="text-muted-foreground">
              Sign up with a user account to appear on the leaderboard.
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-4 mb-8">
              {podiumCard(topSecond, "2nd")}
              {podiumCard(topFirst, "1st")}
              {podiumCard(topThird, "3rd")}
            </div>

            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
              <div>
                <h2 className="text-2xl font-bold">All Rankings</h2>
                <p className="text-muted-foreground text-sm">
                  Ranking updates from saved history and stats.
                </p>
              </div>

              <div className="relative w-full md:w-80">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="Search users..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="input-base pl-10"
                />
              </div>
            </div>

            {filteredLeaderboard.length === 0 ? (
              <div className="card-base p-10 text-center text-muted-foreground">
                No users match your search.
              </div>
            ) : (
              <div className="card-base overflow-hidden">
                <div className="divide-y divide-border">
                  {filteredLeaderboard.map((entry, index) => (
                    <div
                      key={entry.email}
                      className={`flex items-center gap-4 p-5 transition-colors hover:bg-secondary/50 ${getRankStyle(
                        entry.rank
                      )} border-l-4 animate-fade-in`}
                      style={{ animationDelay: `${index * 0.05}s` }}
                    >
                      <div className="w-10 flex items-center justify-center">
                        {entry.rank === 1 ? (
                          <div className="relative">
                            {getRankIcon(entry.rank)}
                            <Crown className="absolute -top-4 -right-3 w-4 h-4 text-yellow-500" />
                          </div>
                        ) : (
                          getRankIcon(entry.rank)
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <h3 className="font-bold truncate">{entry.name}</h3>
                        <p className="text-sm text-muted-foreground truncate">
                          {entry.email}
                        </p>
                      </div>

                      <div className="hidden md:grid grid-cols-4 gap-3 text-center">
                        <div>
                          <p className="font-bold">{entry.debates}</p>
                          <p className="text-xs text-muted-foreground">
                            Debates
                          </p>
                        </div>

                        <div>
                          <p className="font-bold text-green-600">
                            {entry.wins}
                          </p>
                          <p className="text-xs text-muted-foreground">Wins</p>
                        </div>

                        <div>
                          <p className="font-bold text-red-600">
                            {entry.losses}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Losses
                          </p>
                        </div>

                        <div>
                          <p className="font-bold">{entry.winRate}%</p>
                          <p className="text-xs text-muted-foreground">
                            Win Rate
                          </p>
                        </div>
                      </div>

                      <div className="text-right">
                        <p className="font-display text-2xl font-bold">
                          {entry.score.toLocaleString()}
                        </p>
                        <p className="text-xs text-muted-foreground">points</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default Leaderboard;
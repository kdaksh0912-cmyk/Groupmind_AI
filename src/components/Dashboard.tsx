import { useEffect, useState } from "react";
import {
  Plus,
  X,
  Users,
  Clock,
  Trash2,
  Timer,
  Eye,
  Radio,
  DoorOpen,
  Crown,
  Sparkles,
  Search,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { io } from "socket.io-client";
import { getCurrentUser } from "@/lib/authService";

const SOCKET_URL =
  window.location.hostname === "localhost"
    ? "http://localhost:5001"
    : `http://${window.location.hostname}:5001`;

const socket = io(SOCKET_URL, {
  auth: {
    token: localStorage.getItem("authToken"),
  },
});

interface Debate {
  id: string;
  title: string;
  description: string;
  createdBy: string;
  debaters: string[];
  spectators: string[];
  durationMinutes: number;
  createdAt: string;
  startedAt?: string;
}

interface DashboardProps {
  userName: string;
}

const Dashboard = ({ userName }: DashboardProps) => {
  const navigate = useNavigate();
  const currentUser = getCurrentUser();

  const userEmail = currentUser?.email || userName;

  const [debates, setDebates] = useState<Debate[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [form, setForm] = useState({
    title: "",
    description: "",
    durationMinutes: 5,
  });

  useEffect(() => {
    socket.emit("get_debates");

    socket.on("debates_update", (updatedDebates: Debate[]) => {
      setDebates(updatedDebates);
    });

    socket.on("joined_debate", ({ debate, role }) => {
      navigate(`/debate/${debate.id}`, {
        state: {
          debate,
          role,
        },
      });
    });

    socket.on("left_debate", () => {
      socket.emit("get_debates");
    });

    socket.on("room_error", (message: string) => {
      alert(message);
    });

    return () => {
      socket.off("debates_update");
      socket.off("joined_debate");
      socket.off("left_debate");
      socket.off("room_error");
    };
  }, [navigate]);

  const createDebate = () => {
    if (!form.title.trim()) {
      alert("Please enter a debate title.");
      return;
    }

    const debate: Debate = {
      id: Date.now().toString(),
      title: form.title.trim(),
      description: form.description.trim(),
      createdBy: userEmail,
      debaters: [userEmail],
      spectators: [],
      durationMinutes: Number(form.durationMinutes),
      createdAt: new Date().toISOString(),
    };

    socket.emit("create_debate", debate);

    setForm({
      title: "",
      description: "",
      durationMinutes: 5,
    });

    setShowModal(false);

    navigate(`/debate/${debate.id}`, {
      state: {
        debate,
        role: "debater_A",
      },
    });
  };

  const joinAsDebater = (id: string) => {
    const debate = debates.find((d) => d.id === id);

    if (!debate) {
      alert("This debate room could not be found.");
      return;
    }

    if (debate.debaters.includes(userEmail)) {
      const role = debate.debaters[0] === userEmail ? "debater_A" : "debater_B";

      navigate(`/debate/${id}`, {
        state: {
          debate,
          role,
        },
      });

      return;
    }

    socket.emit("join_debate_as_debater", {
      debateId: id,
      userEmail,
    });
  };

  const joinAsSpectator = (id: string) => {
    socket.emit("join_debate_as_spectator", {
      debateId: id,
      userEmail,
    });
  };

  const deleteDebate = (id: string) => {
    const confirmDelete = window.confirm(
      "Are you sure you want to delete this debate room?"
    );

    if (!confirmDelete) return;

    socket.emit("delete_debate", { debateId: id });
  };

  const leaveDebate = (id: string) => {
    const confirmLeave = window.confirm(
      "Are you sure you want to leave this debate room?"
    );

    if (!confirmLeave) return;

    socket.emit("leave_debate_as_debater", {
      debateId: id,
      userEmail,
    });
  };

  const filteredDebates = debates.filter((debate) => {
    const search = searchTerm.toLowerCase();

    return (
      debate.title.toLowerCase().includes(search) ||
      debate.description.toLowerCase().includes(search) ||
      debate.createdBy.toLowerCase().includes(search)
    );
  });

  const waitingDebates = debates.filter((debate) => debate.debaters.length < 2);
  const liveDebates = debates.filter((debate) => debate.debaters.length >= 2);
  const myDebates = debates.filter(
    (debate) =>
      debate.createdBy === userEmail ||
      debate.debaters.includes(userEmail) ||
      debate.spectators.includes(userEmail)
  );

  const formatCreatedTime = (dateString: string) => {
    const parsedDate = new Date(dateString);

    if (Number.isNaN(parsedDate.getTime())) {
      return "Recently created";
    }

    return parsedDate.toLocaleString([], {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const getStatusBadge = (debate: Debate) => {
    const isWaiting = debate.debaters.length < 2;
    const isFull = debate.debaters.length >= 2;

    if (isWaiting) {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-yellow-100 text-yellow-700 border border-yellow-200">
          <Clock size={13} />
          Waiting
        </span>
      );
    }

    if (isFull) {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-green-100 text-green-700 border border-green-200">
          <Radio size={13} />
          Live
        </span>
      );
    }

    return null;
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 py-8">
        <div className="relative overflow-hidden rounded-3xl border border-border bg-gradient-to-br from-primary/15 via-background to-secondary/40 p-8 mb-8 shadow-sm">
          <div className="absolute -top-20 -right-20 h-56 w-56 rounded-full bg-primary/20 blur-3xl" />
          <div className="absolute -bottom-24 -left-24 h-56 w-56 rounded-full bg-purple-500/10 blur-3xl" />

          <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-background/80 border border-border text-sm text-muted-foreground mb-4">
                <Sparkles size={15} />
                AI-powered debate arena
              </div>

              <h1 className="text-3xl md:text-4xl font-bold mb-2">
                Welcome back, {userName}
              </h1>

              <p className="text-muted-foreground max-w-2xl">
                Create a live 1v1 debate room, invite another user from a second
                device, speak or type your arguments, and save completed debates
                to history.
              </p>
            </div>

            <button
              onClick={() => setShowModal(true)}
              className="btn-primary flex items-center justify-center gap-2 px-6 py-3 rounded-xl shadow-lg hover:shadow-xl transition"
            >
              <Plus size={20} />
              Start New Debate
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <div className="card-base p-5">
            <p className="text-sm text-muted-foreground mb-1">Total Rooms</p>
            <p className="text-3xl font-bold">{debates.length}</p>
          </div>

          <div className="card-base p-5">
            <p className="text-sm text-muted-foreground mb-1">Waiting</p>
            <p className="text-3xl font-bold text-yellow-600">
              {waitingDebates.length}
            </p>
          </div>

          <div className="card-base p-5">
            <p className="text-sm text-muted-foreground mb-1">Live</p>
            <p className="text-3xl font-bold text-green-600">
              {liveDebates.length}
            </p>
          </div>

          <div className="card-base p-5">
            <p className="text-sm text-muted-foreground mb-1">My Rooms</p>
            <p className="text-3xl font-bold">{myDebates.length}</p>
          </div>
        </div>

        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
          <div>
            <h2 className="text-2xl font-bold">Available Debate Rooms</h2>
            <p className="text-muted-foreground text-sm">
              Join as a debater or watch as a spectator.
            </p>
          </div>

          <div className="relative w-full md:w-80">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search debates..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="input-base pl-10"
            />
          </div>
        </div>

        {debates.length === 0 ? (
          <div className="card-base p-12 text-center">
            <div className="mx-auto mb-4 h-16 w-16 rounded-2xl bg-primary/10 flex items-center justify-center">
              <Plus className="w-8 h-8 text-primary" />
            </div>

            <h3 className="text-xl font-bold mb-2">No debates created yet</h3>

            <p className="text-muted-foreground mb-6">
              Start your first debate room and let another device join it.
            </p>

            <button
              onClick={() => setShowModal(true)}
              className="btn-primary px-6 py-3 rounded-xl"
            >
              Create First Debate
            </button>
          </div>
        ) : filteredDebates.length === 0 ? (
          <div className="card-base p-10 text-center text-muted-foreground">
            No debates match your search.
          </div>
        ) : (
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-6">
            {filteredDebates.map((debate, index) => {
              const joinedAsDebater = debate.debaters.includes(userEmail);
              const joinedAsSpectator = debate.spectators.includes(userEmail);
              const totalJoined =
                debate.debaters.length + debate.spectators.length;
              const roomFull = debate.debaters.length >= 2 && !joinedAsDebater;
              const isWaiting = debate.debaters.length < 2;
              const isCreator = debate.createdBy === userEmail;

              let debateButtonText = "Join Debate";

              if (joinedAsDebater) {
                debateButtonText = "Rejoin Room";
              } else if (roomFull) {
                debateButtonText = "Room Full";
              }

              return (
                <div
                  key={debate.id}
                  className="card-base p-6 group hover:-translate-y-1 hover:shadow-xl transition-all duration-300"
                  style={{ animationDelay: `${index * 0.05}s` }}
                >
                  <div className="flex items-start justify-between gap-3 mb-5">
                    <div className="space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {getStatusBadge(debate)}

                        {isCreator && (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-primary/10 text-primary border border-primary/20">
                            <Crown size={13} />
                            Creator
                          </span>
                        )}
                      </div>

                      <div>
                        <h3 className="text-xl font-bold mb-2 line-clamp-2">
                          {debate.title}
                        </h3>

                        <p className="text-muted-foreground text-sm line-clamp-3 min-h-[60px]">
                          {debate.description || "Live 1v1 AI debate room"}
                        </p>
                      </div>
                    </div>

                    {isCreator && (
                      <button
                        onClick={() => deleteDebate(debate.id)}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-600 transition hover:bg-red-100 hover:text-red-700"
                        title="Delete debate"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3 mb-5">
                    <div className="rounded-xl bg-secondary/70 p-3">
                      <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
                        <Users size={14} />
                        Debaters
                      </div>
                      <p className="font-bold">{debate.debaters.length}/2</p>
                    </div>

                    <div className="rounded-xl bg-secondary/70 p-3">
                      <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
                        <Eye size={14} />
                        Spectators
                      </div>
                      <p className="font-bold">{debate.spectators.length}</p>
                    </div>

                    <div className="rounded-xl bg-secondary/70 p-3">
                      <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
                        <Timer size={14} />
                        Duration
                      </div>
                      <p className="font-bold">{debate.durationMinutes} min</p>
                    </div>

                    <div className="rounded-xl bg-secondary/70 p-3">
                      <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
                        <Clock size={14} />
                        Created
                      </div>
                      <p className="font-bold text-xs">
                        {formatCreatedTime(debate.createdAt)}
                      </p>
                    </div>
                  </div>

                  <div className="mb-5 rounded-xl border border-border bg-background/70 p-3">
                    <p className="text-xs text-muted-foreground mb-1">
                      Created by
                    </p>
                    <p className="text-sm font-medium truncate">
                      {debate.createdBy}
                    </p>
                  </div>

                  {isWaiting && (
                    <div className="mb-5 p-3 rounded-xl bg-yellow-50 text-yellow-700 border border-yellow-200 text-sm">
                      Waiting for one more debater. Timer starts when the second
                      debater joins.
                    </div>
                  )}

                  <div className="flex gap-2">
                    {joinedAsDebater ? (
                      <>
                        <button
                          onClick={() => joinAsDebater(debate.id)}
                          className="flex-1 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground hover:opacity-90 font-semibold transition"
                        >
                          Rejoin
                        </button>

                        <button
                          onClick={() => leaveDebate(debate.id)}
                          className="flex-1 px-4 py-2.5 rounded-xl bg-red-100 text-red-600 hover:bg-red-200 font-semibold transition flex items-center justify-center gap-2"
                        >
                          <DoorOpen size={16} />
                          Leave
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={() => joinAsDebater(debate.id)}
                          disabled={roomFull}
                          className={`flex-1 px-4 py-2.5 rounded-xl font-semibold transition ${
                            roomFull
                              ? "bg-gray-300 text-gray-500 cursor-not-allowed"
                              : "bg-primary text-primary-foreground hover:opacity-90"
                          }`}
                        >
                          {debateButtonText}
                        </button>

                        <button
                          onClick={() => joinAsSpectator(debate.id)}
                          className="flex-1 px-4 py-2.5 rounded-xl bg-secondary hover:bg-secondary/80 text-secondary-foreground font-semibold transition flex items-center justify-center gap-2"
                        >
                          <Eye size={16} />
                          {joinedAsSpectator ? "Rewatch" : "Spectate"}
                        </button>
                      </>
                    )}
                  </div>

                  <div className="mt-4 pt-4 border-t border-border text-xs text-muted-foreground flex justify-between">
                    <span>{totalJoined} total joined</span>
                    <span>{isWaiting ? "Open room" : "Active debate"}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {showModal && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 px-4">
            <div className="bg-background rounded-3xl p-8 w-full max-w-lg relative shadow-2xl border border-border">
              <button
                onClick={() => setShowModal(false)}
                className="absolute top-4 right-4 p-2 rounded-xl hover:bg-secondary"
              >
                <X size={20} />
              </button>

              <div className="mb-6">
                <div className="h-12 w-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mb-4">
                  <Plus size={24} />
                </div>

                <h2 className="text-2xl font-bold">Create New Debate</h2>

                <p className="text-muted-foreground text-sm mt-1">
                  Set up a room and wait for another debater to join.
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="text-sm font-medium mb-2 block">
                    Debate Title
                  </label>
                  <input
                    type="text"
                    placeholder="Example: Should AI replace homework?"
                    value={form.title}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        title: e.target.value,
                      }))
                    }
                    className="input-base"
                  />
                </div>

                <div>
                  <label className="text-sm font-medium mb-2 block">
                    Description
                  </label>
                  <textarea
                    placeholder="Briefly explain the topic or debate rules..."
                    value={form.description}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        description: e.target.value,
                      }))
                    }
                    className="input-base min-h-[120px] resize-none"
                  />
                </div>

                <div>
                  <label className="text-sm font-medium mb-2 block">
                    Debate Duration
                  </label>
                  <select
                    value={form.durationMinutes}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        durationMinutes: Number(e.target.value),
                      }))
                    }
                    className="input-base"
                  >
                    <option value={1}>1 minute</option>
                    <option value={3}>3 minutes</option>
                    <option value={5}>5 minutes</option>
                    <option value={10}>10 minutes</option>
                    <option value={15}>15 minutes</option>
                    <option value={30}>30 minutes</option>
                  </select>
                </div>

                <div className="flex gap-3 pt-2">
                  <button
                    onClick={() => setShowModal(false)}
                    className="flex-1 px-4 py-3 rounded-xl bg-secondary hover:bg-secondary/80 font-semibold"
                  >
                    Cancel
                  </button>

                  <button
                    onClick={createDebate}
                    className="btn-primary flex-1 py-3 rounded-xl"
                  >
                    Create Debate
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default Dashboard;
import { useEffect, useState } from "react";
import { Plus, X, Users, Clock, Trash2, Timer } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { getCurrentUser } from "@/lib/authService";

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

const STORAGE_KEY = "groupmind_debates";

const Dashboard = ({ userName }: DashboardProps) => {
  const navigate = useNavigate();
  const currentUser = getCurrentUser();

  const userEmail = currentUser?.email || userName;

  const [debates, setDebates] = useState<Debate[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({
    title: "",
    description: "",
    durationMinutes: 5,
  });

  const normalizeDebate = (debate: Debate): Debate => ({
    ...debate,
    debaters: Array.isArray(debate.debaters) ? debate.debaters : [],
    spectators: Array.isArray(debate.spectators) ? debate.spectators : [],
    durationMinutes: debate.durationMinutes || 5,
    createdAt: debate.createdAt || new Date(Number(debate.id)).toISOString(),
  });

  const getSavedDebates = (): Debate[] => {
    try {
      const savedDebates = localStorage.getItem(STORAGE_KEY);
      const parsed = savedDebates ? JSON.parse(savedDebates) : [];
      return parsed.map(normalizeDebate);
    } catch (error) {
      console.error("Failed to load debates:", error);
      return [];
    }
  };

  const saveDebates = (updatedDebates: Debate[]) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updatedDebates));
    setDebates(updatedDebates);
  };

  useEffect(() => {
    setDebates(getSavedDebates());
  }, []);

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

    const savedDebates = getSavedDebates();
    const updatedDebates = [...savedDebates, debate];

    saveDebates(updatedDebates);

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
    const savedDebates = getSavedDebates();
    const debate = savedDebates.find((d) => d.id === id);

    if (!debate) {
      alert("This debate room could not be found.");
      setDebates(savedDebates);
      return;
    }

    const alreadyDebater = debate.debaters.includes(userEmail);

    if (alreadyDebater) {
      const role = debate.debaters[0] === userEmail ? "debater_A" : "debater_B";

      navigate(`/debate/${id}`, {
        state: {
          debate,
          role,
        },
      });

      return;
    }

    if (debate.debaters.length >= 2) {
      alert("This debate room is full. You can spectate instead.");
      return;
    }

    const newDebaters = [...debate.debaters, userEmail];

    const updatedDebate: Debate = {
      ...debate,
      debaters: newDebaters,
      spectators: debate.spectators.filter((email) => email !== userEmail),
      startedAt:
        newDebaters.length >= 2 && !debate.startedAt
          ? new Date().toISOString()
          : debate.startedAt,
    };

    const updatedDebates = savedDebates.map((d) =>
      d.id === id ? updatedDebate : d
    );

    saveDebates(updatedDebates);

    navigate(`/debate/${id}`, {
      state: {
        debate: updatedDebate,
        role: "debater_B",
      },
    });
  };

  const joinAsSpectator = (id: string) => {
    const savedDebates = getSavedDebates();
    const debate = savedDebates.find((d) => d.id === id);

    if (!debate) {
      alert("This debate room could not be found.");
      setDebates(savedDebates);
      return;
    }

    const alreadyDebater = debate.debaters.includes(userEmail);
    const alreadySpectator = debate.spectators.includes(userEmail);

    let updatedDebate = debate;

    if (!alreadyDebater && !alreadySpectator) {
      updatedDebate = {
        ...debate,
        spectators: [...debate.spectators, userEmail],
      };

      const updatedDebates = savedDebates.map((d) =>
        d.id === id ? updatedDebate : d
      );

      saveDebates(updatedDebates);
    }

    navigate(`/debate/${id}`, {
      state: {
        debate: updatedDebate,
        role: "spectator",
      },
    });
  };

  const deleteDebate = (id: string) => {
    const savedDebates = getSavedDebates();
    const debate = savedDebates.find((d) => d.id === id);

    if (!debate) return;

    if (debate.createdBy !== userEmail) {
      alert("Only the room creator can delete this debate.");
      return;
    }

    const confirmDelete = window.confirm(
      "Are you sure you want to delete this debate room?"
    );

    if (!confirmDelete) return;

    const updatedDebates = savedDebates.filter((d) => d.id !== id);
    saveDebates(updatedDebates);
  };

  return (
    <div className="container mx-auto px-4 py-8">
      <h1 className="text-3xl font-bold mb-8">Welcome, {userName}</h1>

      <button
        onClick={() => setShowModal(true)}
        className="btn-primary flex items-center gap-2 px-6 py-3 mb-8"
      >
        <Plus size={20} />
        Start Debate
      </button>

      {debates.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          No debates created yet. Start your first debate.
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {debates.map((debate) => {
            const joinedAsDebater = debate.debaters.includes(userEmail);
            const joinedAsSpectator = debate.spectators.includes(userEmail);
            const totalJoined =
              debate.debaters.length + debate.spectators.length;
            const roomFull = debate.debaters.length >= 2 && !joinedAsDebater;
            const canDelete = debate.createdBy === userEmail;
            const isWaiting = debate.debaters.length < 2;

            let debateButtonText = "Join Debate";

            if (joinedAsDebater) {
              debateButtonText = "Rejoin Room";
            } else if (roomFull) {
              debateButtonText = "Room Full";
            }

            return (
              <div key={debate.id} className="card-base p-6">
                <div className="flex justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-bold mb-2">{debate.title}</h2>

                    <p className="text-muted-foreground mb-4">
                      {debate.description || "Live 1v1 AI debate room"}
                    </p>
                  </div>

                  {canDelete && (
                    <button
                      onClick={() => deleteDebate(debate.id)}
                      className="h-10 w-10 flex items-center justify-center rounded-lg bg-red-100 text-red-600 hover:bg-red-200 transition"
                      title="Delete room"
                    >
                      <Trash2 size={18} />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground mb-4">
                  <span className="flex items-center gap-1">
                    <Users size={16} />
                    {totalJoined} joined
                  </span>

                  <span className="flex items-center gap-1">
                    <Clock size={16} />
                    {isWaiting ? "Waiting" : "Live"}
                  </span>

                  <span className="flex items-center gap-1">
                    <Timer size={16} />
                    {debate.durationMinutes} min
                  </span>
                </div>

                {isWaiting && (
                  <p className="text-sm text-yellow-600 mb-4">
                    Waiting for another debater to join.
                  </p>
                )}

                <div className="flex gap-2">
                  <button
                    onClick={() => joinAsDebater(debate.id)}
                    disabled={roomFull}
                    className={`flex-1 px-4 py-2 rounded-lg font-semibold transition ${
                      roomFull
                        ? "bg-gray-300 text-gray-500 cursor-not-allowed"
                        : "bg-primary text-primary-foreground hover:opacity-90"
                    }`}
                  >
                    {debateButtonText}
                  </button>

                  <button
                    onClick={() => joinAsSpectator(debate.id)}
                    className="flex-1 px-4 py-2 rounded-lg bg-secondary hover:bg-secondary/80 text-secondary-foreground font-semibold transition"
                  >
                    {joinedAsSpectator ? "Rejoin Spectate" : "Spectate"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 px-4">
          <div className="bg-background rounded-2xl p-8 w-full max-w-md relative">
            <button
              onClick={() => setShowModal(false)}
              className="absolute top-4 right-4 p-2 rounded-lg hover:bg-secondary"
            >
              <X size={20} />
            </button>

            <h2 className="text-2xl font-bold mb-6">Create New Debate</h2>

            <div className="space-y-4">
              <input
                type="text"
                placeholder="Debate title"
                value={form.title}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    title: e.target.value,
                  }))
                }
                className="input-base"
              />

              <textarea
                placeholder="Debate description"
                value={form.description}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    description: e.target.value,
                  }))
                }
                className="input-base min-h-[120px] resize-none"
              />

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

              <button onClick={createDebate} className="btn-primary w-full py-3">
                Create Debate
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Dashboard;
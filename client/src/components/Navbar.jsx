import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Disc3, Library, ShieldCheck, User, LogOut, Radio } from 'lucide-react';
import { useAuthStore } from '../store/authStore.js';

export function Navbar() {
  const { user, logout } = useAuthStore();
  const location = useLocation();
  const navigate = useNavigate();

  const navItemClass = (path) =>
    `flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium transition ${
      location.pathname === path
        ? 'bg-[#1ED760]/15 text-[#1ED760] border border-[#1ED760]/30'
        : 'text-[#A1A1AA] hover:text-[#F4F4F5] hover:bg-white/5'
    }`;

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0A0A0F]/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
        <Link to="/" className="flex items-center gap-2.5 group">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#1ED760] to-[#8B5CF6] text-[#0A0A0F] shadow-lg shadow-[#1ED760]/20">
            <Radio className="h-5 w-5" />
          </div>
          <div>
            <span className="text-lg font-bold tracking-tight text-[#F4F4F5]">PulseJam</span>
            <span className="hidden sm:inline-block ml-2 text-[11px] uppercase tracking-widest text-[#A1A1AA]">
              In Sync
            </span>
          </div>
        </Link>

        <nav className="flex items-center gap-1 sm:gap-2">
          <Link to="/" className={navItemClass('/')}>
            <Disc3 className="h-4 w-4" />
            <span className="hidden sm:inline">Rooms</span>
          </Link>
          <Link to="/library" className={navItemClass('/library')}>
            <Library className="h-4 w-4" />
            <span className="hidden sm:inline">Library</span>
          </Link>
          {user && !user.isGuest && (
            <Link to="/me" className={navItemClass('/me')}>
              <User className="h-4 w-4" />
              <span className="hidden sm:inline">Profile</span>
            </Link>
          )}
          {user?.role === 'ADMIN' && (
            <Link to="/admin" className={navItemClass('/admin')}>
              <ShieldCheck className="h-4 w-4" />
              <span className="hidden sm:inline">Admin</span>
            </Link>
          )}
        </nav>

        <div className="flex items-center gap-2">
          {user ? (
            <>
              <div className="hidden md:flex items-center gap-2 rounded-full bg-[#15151F] border border-white/10 px-3 py-1.5 text-xs">
                <span className="h-2 w-2 rounded-full bg-[#1ED760]" />
                <span className="font-medium text-[#F4F4F5] max-w-[120px] truncate">{user.name}</span>
                {user.isGuest && (
                  <span className="rounded bg-[#8B5CF6]/20 px-1.5 py-0.5 text-[10px] text-[#C4B5FD]">
                    Guest
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                className="flex items-center gap-1.5 rounded-full border border-white/10 bg-[#15151F] px-3 py-1.5 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F5] hover:border-white/25 transition cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                to="/login"
                className="rounded-full px-3.5 py-1.5 text-xs font-medium text-[#F4F4F5] hover:bg-white/10 transition"
              >
                Log in
              </Link>
              <Link
                to="/register"
                className="rounded-full bg-[#1ED760] px-3.5 py-1.5 text-xs font-semibold text-[#0A0A0F] hover:brightness-110 transition"
              >
                Sign up
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

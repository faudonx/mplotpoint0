import { useState, useRef, useEffect, type FormEvent } from 'react';
import { X, LogIn, UserPlus, AlertCircle } from 'lucide-react';
import { auth, db, googleProvider, ensureGoogleUserProfile } from '../lib/firebase';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
} from 'firebase/auth';
import { doc, setDoc, collection, query, where, getDocs } from 'firebase/firestore';

export function AuthModal({ isOpen, onClose, onNotify }: any) {
  const [isLogin, setIsLogin] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isPopupBlocked, setIsPopupBlocked] = useState(false);
  const swipeRef = useRef<HTMLDivElement>(null);

  // Form states
  const [loginNickname, setLoginNickname] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [regFullName, setRegFullName] = useState('');
  const [regNickname, setRegNickname] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    setIsPopupBlocked(false);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isNicknameAvailable = async (nickname: string) => {
    try {
      const q = query(collection(db, 'users'), where('nickname', '==', nickname));
      const snap = await getDocs(q);
      return snap.empty;
    } catch {
      return true;
    }
  };

  const getUserByNickname = async (nickname: string) => {
    const q = query(collection(db, 'users'), where('nickname', '==', nickname));
    const snap = await getDocs(q);
    if (!snap.empty) return { email: snap.docs[0].data().email };
    return null;
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    setIsPopupBlocked(false);
    setLoading(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      await ensureGoogleUserProfile(result.user);
      onNotify?.('Signed in with Google', 'success');
      onClose();
    } catch (error: any) {
      if (error.code === 'auth/popup-blocked') {
        setIsPopupBlocked(true);
        setErrorMsg(
          'Pop-up blocked by your browser. Tap "Always show" in your browser bar, or use "Sign In with Redirect" below.'
        );
      } else if (error.code === 'auth/unauthorized-domain') {
        setErrorMsg(
          `Domain "${window.location.hostname}" is not authorized in Firebase Console (Authentication → Settings → Authorized domains).`
        );
      } else if (error.code !== 'auth/popup-closed-by-user' && error.code !== 'auth/cancelled-popup-request') {
        setErrorMsg(error.message || 'Google Sign-In failed. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleRedirect = async () => {
    setErrorMsg('');
    setLoading(true);
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (error: any) {
      if (error.code === 'auth/unauthorized-domain') {
        setErrorMsg(
          `Domain "${window.location.hostname}" is not authorized in Firebase Console (Authentication → Settings → Authorized domains).`
        );
      } else {
        setErrorMsg(error.message || 'Redirect failed. Please check browser permissions.');
      }
      setLoading(false);
    }
  };

  const handleLogin = async (e?: FormEvent) => {
    e?.preventDefault();
    setErrorMsg('');
    const identifier = loginNickname.trim();
    if (!identifier || !loginPassword) {
      setErrorMsg('Please enter both username/email and password.');
      return;
    }
    setLoading(true);
    try {
      let targetEmail = identifier;
      if (!identifier.includes('@')) {
        try {
          const userData = await getUserByNickname(identifier);
          if (!userData) {
            setErrorMsg('Username not found. Try signing in with your email address.');
            return;
          }
          targetEmail = userData.email;
        } catch (lookupErr: any) {
          if (lookupErr?.code === 'permission-denied') {
            setErrorMsg('Please enter your email address (or use Google Sign-In) to log in.');
            return;
          }
          throw lookupErr;
        }
      }
      await signInWithEmailAndPassword(auth, targetEmail, loginPassword);
      onNotify?.('Welcome back!', 'success');
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || 'Invalid credentials. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e?: FormEvent) => {
    e?.preventDefault();
    setErrorMsg('');
    if (!regFullName.trim() || !regNickname.trim() || !regEmail.trim() || regPassword.length < 6) {
      setErrorMsg('All fields are required and password must be at least 6 characters.');
      return;
    }
    setLoading(true);
    try {
      if (!(await isNicknameAvailable(regNickname.trim()))) {
        setErrorMsg('That username is already taken.');
        return;
      }
      const cred = await createUserWithEmailAndPassword(auth, regEmail.trim(), regPassword);
      await setDoc(doc(db, 'users', cred.user.uid), {
        fullName: regFullName.trim(),
        nickname: regNickname.trim(),
        email: regEmail.trim(),
        photoURL: null,
        provider: 'email',
        createdAt: new Date().toISOString(),
      });
      onNotify?.('Account created successfully!', 'success');
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || 'Registration failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const toggleView = (login: boolean) => {
    setErrorMsg('');
    setIsLogin(login);
    if (swipeRef.current) {
      swipeRef.current.scrollTo({
        left: login ? 0 : swipeRef.current.clientWidth,
        behavior: 'smooth',
      });
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/85 flex items-start sm:items-center justify-center z-[11500] animate-fadeIn pt-16 sm:pt-20 pb-6 px-3 sm:px-4 overflow-y-auto"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-[440px] bg-modal-bg rounded-2xl p-5 sm:p-7 border border-white/10 relative max-h-[86vh] overflow-y-auto animate-scaleIn shadow-2xl">
        <button
          type="button"
          aria-label="Close authentication modal"
          className="absolute top-3 right-3 text-text-secondary hover:text-white transition-colors min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer"
          onClick={onClose}
        >
          <X className="w-5 h-5" />
        </button>

        {errorMsg && (
          <div className="mt-4 mb-2 flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div
          ref={swipeRef}
          className="flex overflow-x-auto snap-x snap-mandatory gap-0 scrollbar-hide rounded-xl my-2"
          onScroll={(e) => {
            const el = e.currentTarget;
            setIsLogin(el.scrollLeft < el.clientWidth / 2);
          }}
        >
          {/* Login Card */}
          <form className="min-w-full snap-start p-1" onSubmit={handleLogin}>
            <h3 className="font-display text-2xl font-bold mb-1.5">Welcome Back</h3>
            <p className="text-text-secondary mb-6 text-sm">Login to continue watching and saving favorites</p>

            <button
              type="button"
              className="w-full p-3 bg-white text-[#1f1f1f] border border-[#dadce0] rounded-xl font-semibold text-sm cursor-pointer transition-opacity duration-150 flex items-center justify-center gap-3 mb-4 hover:opacity-95 disabled:opacity-60 disabled:pointer-events-none"
              onClick={handleGoogleSignIn}
              disabled={loading}
            >
              <svg width="18" height="18" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M19.6 10.227c0-.709-.064-1.39-.182-2.045H10v3.868h5.382a4.6 4.6 0 01-1.996 3.018v2.51h3.232c1.891-1.742 2.982-4.305 2.982-7.35z" fill="#4285F4"/>
                <path d="M10 20c2.7 0 4.964-.895 6.618-2.423l-3.232-2.509c-.895.6-2.04.955-3.386.955-2.605 0-4.81-1.76-5.595-4.123H1.064v2.59A9.996 9.996 0 0010 20z" fill="#34A853"/>
                <path d="M4.405 11.9c-.2-.6-.314-1.24-.314-1.9 0-.66.114-1.3.314-1.9V5.51H1.064A9.996 9.996 0 000 10c0 1.614.386 3.14 1.064 4.49l3.34-2.59z" fill="#FBBC05"/>
                <path d="M10 3.977c1.468 0 2.786.505 3.823 1.496l2.868-2.868C14.959.99 12.695 0 10 0 6.09 0 2.71 2.24 1.064 5.51l3.34 2.59C5.19 5.737 7.395 3.977 10 3.977z" fill="#EA4335"/>
              </svg>
              Continue with Google
            </button>

            {isPopupBlocked && (
              <button
                type="button"
                className="w-full p-3 bg-accent text-white rounded-xl font-semibold text-sm cursor-pointer transition-opacity duration-150 flex items-center justify-center gap-2 mb-4 hover:opacity-95"
                onClick={handleGoogleRedirect}
                disabled={loading}
              >
                Sign In with Redirect (Full Page)
              </button>
            )}

            <div className="flex items-center my-5 text-text-secondary text-xs before:content-[''] before:flex-1 before:h-px before:bg-white/10 after:content-[''] after:flex-1 after:h-px after:bg-white/10">
              <span className="px-3">or</span>
            </div>

            <div className="relative mb-5">
              <input
                type="text"
                placeholder=" "
                className="floating-input w-full p-3.5 border border-white/15 rounded-xl bg-surface text-white text-base sm:text-sm transition-colors focus:outline-none focus:border-accent"
                value={loginNickname}
                onChange={(e) => setLoginNickname(e.target.value)}
              />
              <label className="absolute left-4 top-3.5 text-text-secondary pointer-events-none transition-all duration-150 px-1 text-sm">
                Username or Email
              </label>
            </div>
            <div className="relative mb-5">
              <input
                type="password"
                placeholder=" "
                className="floating-input w-full p-3.5 border border-white/15 rounded-xl bg-surface text-white text-base sm:text-sm transition-colors focus:outline-none focus:border-accent"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
              />
              <label className="absolute left-4 top-3.5 text-text-secondary pointer-events-none transition-all duration-150 px-1 text-sm">
                Password
              </label>
            </div>
            <button
              type="submit"
              className="w-full p-3.5 bg-accent text-white rounded-xl text-sm font-bold cursor-pointer transition-opacity duration-150 flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-60 disabled:pointer-events-none"
              disabled={loading}
            >
              <LogIn className="w-4 h-4" /> {loading ? 'Signing in...' : 'Log In'}
            </button>
            <div className="text-center mt-5 text-text-secondary text-sm">
              Don't have an account?
              <button
                type="button"
                className="text-accent font-semibold cursor-pointer bg-transparent p-0 ml-1.5 hover:underline"
                onClick={() => toggleView(false)}
              >
                Sign up
              </button>
            </div>
          </form>

          {/* Register Card */}
          <form className="min-w-full snap-start p-1" onSubmit={handleRegister}>
            <h3 className="font-display text-2xl font-bold mb-1.5">Create Account</h3>
            <p className="text-text-secondary mb-6 text-sm">Join MPlotPoint and build your watchlist</p>

            <button
              type="button"
              className="w-full p-3 bg-white text-[#1f1f1f] border border-[#dadce0] rounded-xl font-semibold text-sm cursor-pointer transition-opacity duration-150 flex items-center justify-center gap-3 mb-4 hover:opacity-95 disabled:opacity-60 disabled:pointer-events-none"
              onClick={handleGoogleSignIn}
              disabled={loading}
            >
              <svg width="18" height="18" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M19.6 10.227c0-.709-.064-1.39-.182-2.045H10v3.868h5.382a4.6 4.6 0 01-1.996 3.018v2.51h3.232c1.891-1.742 2.982-4.305 2.982-7.35z" fill="#4285F4"/>
                <path d="M10 20c2.7 0 4.964-.895 6.618-2.423l-3.232-2.509c-.895.6-2.04.955-3.386.955-2.605 0-4.81-1.76-5.595-4.123H1.064v2.59A9.996 9.996 0 0010 20z" fill="#34A853"/>
                <path d="M4.405 11.9c-.2-.6-.314-1.24-.314-1.9 0-.66.114-1.3.314-1.9V5.51H1.064A9.996 9.996 0 000 10c0 1.614.386 3.14 1.064 4.49l3.34-2.59z" fill="#FBBC05"/>
                <path d="M10 3.977c1.468 0 2.786.505 3.823 1.496l2.868-2.868C14.959.99 12.695 0 10 0 6.09 0 2.71 2.24 1.064 5.51l3.34 2.59C5.19 5.737 7.395 3.977 10 3.977z" fill="#EA4335"/>
              </svg>
              Sign up with Google
            </button>

            {isPopupBlocked && (
              <button
                type="button"
                className="w-full p-3 bg-accent text-white rounded-xl font-semibold text-sm cursor-pointer transition-opacity duration-150 flex items-center justify-center gap-2 mb-4 hover:opacity-95"
                onClick={handleGoogleRedirect}
                disabled={loading}
              >
                Sign up with Redirect (Full Page)
              </button>
            )}

            <div className="flex items-center my-5 text-text-secondary text-xs before:content-[''] before:flex-1 before:h-px before:bg-white/10 after:content-[''] after:flex-1 after:h-px after:bg-white/10">
              <span className="px-3">or</span>
            </div>

            <div className="relative mb-4">
              <input
                type="text"
                placeholder=" "
                className="floating-input w-full p-3.5 border border-white/15 rounded-xl bg-surface text-white text-base sm:text-sm transition-colors focus:outline-none focus:border-accent"
                value={regFullName}
                onChange={(e) => setRegFullName(e.target.value)}
              />
              <label className="absolute left-4 top-3.5 text-text-secondary pointer-events-none transition-all duration-150 px-1 text-sm">
                Full Name
              </label>
            </div>
            <div className="relative mb-4">
              <input
                type="text"
                placeholder=" "
                className="floating-input w-full p-3.5 border border-white/15 rounded-xl bg-surface text-white text-base sm:text-sm transition-colors focus:outline-none focus:border-accent"
                value={regNickname}
                onChange={(e) => setRegNickname(e.target.value)}
              />
              <label className="absolute left-4 top-3.5 text-text-secondary pointer-events-none transition-all duration-150 px-1 text-sm">
                Username
              </label>
            </div>
            <div className="relative mb-4">
              <input
                type="email"
                placeholder=" "
                className="floating-input w-full p-3.5 border border-white/15 rounded-xl bg-surface text-white text-base sm:text-sm transition-colors focus:outline-none focus:border-accent"
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
              />
              <label className="absolute left-4 top-3.5 text-text-secondary pointer-events-none transition-all duration-150 px-1 text-sm">
                Email Address
              </label>
            </div>
            <div className="relative mb-5">
              <input
                type="password"
                placeholder=" "
                className="floating-input w-full p-3.5 border border-white/15 rounded-xl bg-surface text-white text-base sm:text-sm transition-colors focus:outline-none focus:border-accent"
                value={regPassword}
                onChange={(e) => setRegPassword(e.target.value)}
              />
              <label className="absolute left-4 top-3.5 text-text-secondary pointer-events-none transition-all duration-150 px-1 text-sm">
                Password
              </label>
            </div>
            <button
              type="submit"
              className="w-full p-3.5 bg-accent text-white rounded-xl text-sm font-bold cursor-pointer transition-opacity duration-150 flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-60 disabled:pointer-events-none"
              disabled={loading}
            >
              <UserPlus className="w-4 h-4" /> {loading ? 'Creating...' : 'Create Account'}
            </button>
            <div className="text-center mt-5 text-text-secondary text-sm">
              Already have an account?
              <button
                type="button"
                className="text-accent font-semibold cursor-pointer bg-transparent p-0 ml-1.5 hover:underline"
                onClick={() => toggleView(true)}
              >
                Log in
              </button>
            </div>
          </form>
        </div>

        <div className="flex justify-center gap-2.5 mt-3">
          <button
            type="button"
            aria-label="Show login form"
            className={`h-2 rounded-full cursor-pointer transition-all duration-200 ${
              isLogin ? 'bg-accent w-7' : 'bg-white/25 w-2'
            }`}
            onClick={() => toggleView(true)}
          />
          <button
            type="button"
            aria-label="Show registration form"
            className={`h-2 rounded-full cursor-pointer transition-all duration-200 ${
              !isLogin ? 'bg-accent w-7' : 'bg-white/25 w-2'
            }`}
            onClick={() => toggleView(false)}
          />
        </div>
      </div>
    </div>
  );
}

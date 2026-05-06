import React, { useState, useEffect } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, doc, onSnapshot, updateDoc, getDoc } from 'firebase/firestore';

// --- CONFIGURATION ---
// Note: These variables are typically injected into the environment in a real deployment
const firebaseConfig = {
  apiKey: "AIzaSyDxdmYwD-hvGCkw4_sJspPkSFlM0aiRYzY",
  authDomain: "chess-tournament-915a1.firebaseapp.com",
  projectId: "chess-tournament-915a1",
  storageBucket: "chess-tournament-915a1.firebasestorage.app",
  messagingSenderId: "983306663645",
  appId: "1:983306663645:web:2636754ba809af75ff8d34",
  measurementId: "G-6LRGJVGVJT"
}; 

const initialAuthToken = null; 
const appId = firebaseConfig.projectId; 
const SEASON_DOC_ID = 'season-2';
const COLLECTION_PATH = 'seasons';
// --- END CONFIGURATION ---

// --- Utility Components ---

const LoadingSpinner = () => (
  <div className="flex justify-center items-center p-8">
    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-500"></div>
    <span className="ml-3 text-gray-600">Loading Data from Firestore...</span>
  </div>
);

const ErrorMessage = ({ message }) => (
  <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded-md relative shadow-md" role="alert">
    <strong className="font-bold">Error: </strong>
    <span className="block sm:inline">{message}</span>
  </div>
);

// --- CRUD Components ---

// Component to display and edit top-level season metadata
const SeasonMetadataEditor = ({ seasonData, db, appId }) => {
    const [name, setName] = useState(seasonData.name || '');
    const [tagline, setTagline] = useState(seasonData.tagline || '');
    const [status, setStatus] = useState(seasonData.status || 'upcoming');
    const [isUpdating, setIsUpdating] = useState(false);
    const [updateError, setUpdateError] = useState(null);
    const [updateSuccess, setUpdateSuccess] = useState(false);

    // Sync local state when external data (seasonData) changes
    useEffect(() => {
        if (seasonData) {
            setName(seasonData.name || '');
            setTagline(seasonData.tagline || '');
            setStatus(seasonData.status || 'upcoming');
        }
    }, [seasonData]);

    const handleUpdateMetadata = async () => {
        setUpdateError(null);
        setUpdateSuccess(false);
        setIsUpdating(true);

        const seasonRef = doc(db, 'artifacts', appId, 'public', 'data', COLLECTION_PATH, SEASON_DOC_ID);

        try {
            await updateDoc(seasonRef, {
                name: name,
                tagline: tagline,
                status: status,
                lastUpdated: new Date().toISOString() 
            });
            setUpdateSuccess(true);
        } catch (error) {
            console.error("Failed to update metadata:", error);
            setUpdateError(error.message);
            setUpdateSuccess(false);
        } finally {
            setIsUpdating(false);
            setTimeout(() => setUpdateSuccess(false), 3000); // Clear success message
        }
    };

    return (
        <div className="p-6 bg-white rounded-xl shadow-lg border border-indigo-100 space-y-4">
            <h2 className="text-2xl font-extrabold text-indigo-700 border-b pb-2">Season Metadata</h2>
            
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Name */}
                <div>
                    <label className="block text-sm font-medium text-gray-700">Name</label>
                    <input
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 p-2 border"
                    />
                </div>
                {/* Tagline */}
                <div>
                    <label className="block text-sm font-medium text-gray-700">Tagline</label>
                    <input
                        type="text"
                        value={tagline}
                        onChange={(e) => setTagline(e.target.value)}
                        className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 p-2 border"
                    />
                </div>
                {/* Status */}
                <div>
                    <label className="block text-sm font-medium text-gray-700">Status</label>
                    <select
                        value={status}
                        onChange={(e) => setStatus(e.target.value)}
                        className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 p-2 border"
                    >
                        <option value="upcoming">Upcoming</option>
                        <option value="scheduled">Scheduled</option>
                        <option value="completed">Completed</option>
                    </select>
                </div>
            </div>

            <div className="flex items-center justify-end space-x-3 pt-2">
                {updateSuccess && (
                    <p className="text-sm text-green-600 font-medium transition duration-300">
                        Metadata updated successfully!
                    </p>
                )}
                <button
                    onClick={handleUpdateMetadata}
                    disabled={isUpdating}
                    className={`px-6 py-2 text-white font-semibold rounded-lg shadow-md transition-all duration-200 ${
                        isUpdating ? 'bg-indigo-400 cursor-not-allowed' : 'bg-indigo-600 hover:bg-indigo-700 active:scale-95'
                    }`}
                >
                    {isUpdating ? 'Updating...' : 'Save Metadata'}
                </button>
            </div>

            {updateError && <ErrorMessage message={updateError} />}
        </div>
    );
};

// Component to handle individual match score updates
const MatchScoreUpdater = ({ match, db, appId }) => {
  const [p1Score, setP1Score] = useState(match.player1Score || 0);
  const [p2Score, setP2Score] = useState(match.player2Score || 0);
  const [status, setStatus] = useState(match.status);
  const [isUpdating, setIsUpdating] = useState(false);
  const [updateError, setUpdateError] = useState(null);

  useEffect(() => {
    // Reset local state when the match prop changes (due to real-time update)
    setP1Score(match.player1Score || 0);
    setP2Score(match.player2Score || 0);
    setStatus(match.status);
  }, [match]);

  // The critical function: implements the Read-Modify-Write pattern for arrays
  const handleUpdate = async () => {
    setUpdateError(null);
    setIsUpdating(true);

    try {
      // 1. Determine the winner based on local state scores/status
      let winnerId = '';
      if (status === 'completed') {
        const score1 = parseInt(p1Score);
        const score2 = parseInt(p2Score);
        if (score1 > score2) winnerId = match.player1Id;
        else if (score2 > score1) winnerId = match.player2Id;
        else winnerId = 'draw';
      }

      const seasonRef = doc(db, 'artifacts', appId, 'public', 'data', COLLECTION_PATH, SEASON_DOC_ID);

      // 2. Fetch the current document (READ)
      const docSnapshot = await getDoc(seasonRef);
      if (!docSnapshot.exists()) {
          throw new Error("Season document not found during update.");
      }

      const seasonData = docSnapshot.data();
      
      // 3. Find the specific match and update it (MODIFY)
      const updatedMatches = seasonData.matches.map(m => {
          if (m.id === match.id) {
              return {
                  ...m,
                  status: status,
                  player1Score: parseInt(p1Score),
                  player2Score: parseInt(p2Score),
                  winner: winnerId
              };
          }
          return m;
      });

      // 4. Write the entire modified array back to Firestore (WRITE)
      await updateDoc(seasonRef, {
          matches: updatedMatches
      });

    } catch (error) {
      console.error("Failed to update match:", error);
      setUpdateError(error.message);
    } finally {
      setIsUpdating(false);
    }
  };

  const getWinnerText = () => {
      if (status !== 'completed') return 'N/A';
      if (p1Score > p2Score) return `${match.player1Id} wins`;
      if (p2Score > p1Score) return `${match.player2Id} wins`;
      return 'Draw';
  }

  return (
    <div className="bg-white p-4 rounded-xl shadow-md border border-gray-100 transition duration-150 hover:shadow-lg flex flex-col md:flex-row justify-between items-start md:items-center space-y-3 md:space-y-0 md:space-x-4">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-indigo-600 uppercase">{match.round}</p>
        <p className="text-xl font-bold text-gray-800 truncate">
          {match.player1Id} <span className="text-gray-400 font-medium">vs</span> {match.player2Id}
        </p>
        <p className="text-sm text-gray-500">Status: <span className={`font-medium ${status === 'completed' ? 'text-green-600' : 'text-yellow-600'}`}>{status.toUpperCase()}</span></p>
        <p className="text-sm text-gray-500">Winner: <span className="font-medium text-gray-700">{getWinnerText()}</span></p>
      </div>

      <div className="flex items-center space-x-4">
        {/* Status Dropdown */}
        <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="p-2 border border-gray-300 rounded-lg focus:ring-indigo-500 focus:border-indigo-500 text-sm"
        >
          <option value="scheduled">Scheduled</option>
          <option value="completed">Completed</option>
        </select>
        
        {/* Score Inputs */}
        <div className="flex flex-col space-y-1">
            <label className="text-xs text-gray-500">{match.player1Id} Score:</label>
            <input
              type="number"
              value={p1Score}
              onChange={(e) => setP1Score(e.target.value)}
              className="w-16 p-2 border border-gray-300 rounded-lg text-center"
              min="0"
            />
        </div>
        <div className="flex flex-col space-y-1">
            <label className="text-xs text-gray-500">{match.player2Id} Score:</label>
            <input
              type="number"
              value={p2Score}
              onChange={(e) => setP2Score(e.target.value)}
              className="w-16 p-2 border border-gray-300 rounded-lg text-center"
              min="0"
            />
        </div>

        {/* Update Button */}
        <button
          onClick={handleUpdate}
          disabled={isUpdating}
          className={`px-4 py-2 text-white font-medium rounded-lg shadow-md transition-all duration-200 ${
            isUpdating ? 'bg-indigo-400 cursor-not-allowed' : 'bg-indigo-600 hover:bg-indigo-700 active:scale-95'
          }`}
        >
          {isUpdating ? 'Saving...' : 'Update'}
        </button>
      </div>
      {updateError && <div className="mt-2 w-full"><ErrorMessage message={updateError} /></div>}
    </div>
  );
};

// Main App Component
const App = () => {
  const [seasonData, setSeasonData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [userId, setUserId] = useState(null);
  const [db, setDb] = useState(null);

  // 1. Firebase Initialization and Authentication
  useEffect(() => {
    if (!firebaseConfig.projectId) {
        setError("Firebase config is missing Project ID. Cannot initialize Firebase.");
        setLoading(false);
        return;
    }

    try {
      const app = initializeApp(firebaseConfig);
      const firestore = getFirestore(app);
      const firebaseAuth = getAuth(app);
      setDb(firestore);

      // Log in using the custom token or anonymously
      const signIn = async () => {
        try {
          if (initialAuthToken) {
            await signInWithCustomToken(firebaseAuth, initialAuthToken);
          } else {
            await signInAnonymously(firebaseAuth);
          }
        } catch (e) {
          console.error("Auth sign-in failed:", e);
        }
      };
      signIn();

      // Set up Auth State Listener
      const unsubscribeAuth = onAuthStateChanged(firebaseAuth, (user) => {
        setUserId(user ? user.uid : null);
      });

      return () => unsubscribeAuth();
    } catch (e) {
      console.error("Firebase initialization failed:", e);
      setError("Failed to initialize Firebase services. Check console for config errors.");
      setLoading(false);
    }
  }, []); // Run only once for initialization

  // 2. Data Fetching (runs after Auth is ready)
  useEffect(() => {
    if (!db || !userId) return; // Wait for Firebase and Auth to be ready

    // Path: /artifacts/{projectId}/public/data/seasons/season-2
    const docRef = doc(db, 'artifacts', appId, 'public', 'data', COLLECTION_PATH, SEASON_DOC_ID);

    // Real-time listener
    const unsubscribeSnapshot = onSnapshot(docRef, (docSnap) => {
      if (docSnap.exists()) {
        setSeasonData(docSnap.data());
        setError(null);
      } else {
        // Document not found - this is the intended behavior when no hardcoded data is used
        setSeasonData(null);
        setError(`Document '/${COLLECTION_PATH}/${SEASON_DOC_ID}' not found in Firestore. Please ensure the document is created.`);
      }
      setLoading(false);
    }, (e) => {
      console.error("Firestore snapshot error:", e);
      setError(`Failed to fetch data: ${e.message}. Check console for details.`);
      setLoading(false);
    });

    // Cleanup listener on unmount
    return () => unsubscribeSnapshot();
  }, [db, userId]); 

  // Filter matches to only show Group Stage matches for simplicity in this UI
  const groupMatches = seasonData?.matches?.filter(m => m.stage === 'group') || [];


  return (
    <div className="min-h-screen bg-gray-50 p-4 sm:p-8 font-sans">
      <script src="https://cdn.tailwindcss.com"></script>

      <header className="mb-8 p-6 bg-white shadow-xl rounded-2xl">
        <h1 className="text-3xl font-black text-gray-900 flex items-center">
            Season Data Admin Panel
        </h1>
        <p className="text-sm text-gray-500 mt-2">
          Authenticated User ID: <code className="font-mono text-xs bg-gray-100 p-1 rounded text-indigo-700">{userId || 'Waiting for Auth...'}</code>
        </p>
        <p className="text-sm text-gray-500">
          Target Document: <code className="font-mono text-xs bg-gray-100 p-1 rounded">/artifacts/{appId}/public/data/{COLLECTION_PATH}/{SEASON_DOC_ID}</code>
        </p>
      </header>

      <main className="max-w-7xl mx-auto space-y-8">
        {loading && <LoadingSpinner />}

        {error && <ErrorMessage message={error} />}
        
        {/* Render UI only if data is successfully loaded */}
        {seasonData && !loading && (
          <>
            {/* Metadata Editor */}
            <SeasonMetadataEditor seasonData={seasonData} db={db} appId={appId} />
            
            {/* Match Score Editor */}
            <div className="p-6 bg-white rounded-xl shadow-lg border border-indigo-100">
              <h2 className="text-2xl font-extrabold text-indigo-700 border-b pb-2 mb-4">
                Group Stage Match Score Editor ({groupMatches.length} Matches)
              </h2>
              <p className="text-sm text-gray-600 mb-6">
                Update scores and change match status. Updates are applied instantly to Firestore using the **Read-Modify-Write** pattern.
              </p>
              
              <div className="space-y-4">
                {groupMatches.length > 0 ? (
                  groupMatches.map(match => (
                    <MatchScoreUpdater 
                      key={match.id} 
                      match={match} 
                      db={db}
                      appId={appId}
                    />
                  ))
                ) : (
                  <p className="text-gray-500 italic">No group stage matches found in the data.</p>
                )}
              </div>
            </div>

            {/* Raw Data Viewer (For debugging/full context) */}
            <div className="p-6 bg-gray-800 rounded-xl shadow-lg">
                <h2 className="text-xl font-bold text-white mb-2">Raw Data (Read-Only)</h2>
                <pre className="text-sm text-green-300 overflow-x-auto p-4 bg-gray-900 rounded-lg max-h-96">
                    {JSON.stringify(seasonData, null, 2)}
                </pre>
            </div>
          </>
        )}

        {!seasonData && !loading && !error.includes("Failed to initialize Firebase") && (
            <div className="p-8 bg-yellow-100 border border-yellow-400 text-yellow-800 rounded-xl shadow-md text-center">
                <h3 className="text-xl font-bold mb-2">Document Missing</h3>
                <p>The document for `season-2` was not found at the public path in your Firestore. Please create it manually in the console or by using the previous application's initialization feature.</p>
                <p className="mt-2 text-sm text-yellow-700">The application cannot perform CRUD operations until the document exists.</p>
            </div>
        )}
      </main>
    </div>
  );
};

export default App;
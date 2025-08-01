import React, { useState, useEffect } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInWithCustomToken, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, doc, setDoc, getDoc, collection, query, where, onSnapshot, updateDoc } from 'firebase/firestore';
import {
    PlusCircle,
    Users,
    Key,
    User,
    Play,
    Send,
    MessageCircle,
    ChevronDown,
    ChevronUp
} from 'lucide-react';

const firebaseConfig = JSON.parse(typeof __firebase_config !== 'undefined' ? __firebase_config : '{}');
const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';
const initialAuthToken = typeof __initial_auth_token !== 'undefined' ? __initial_auth_token : null;

// Initialize Firebase App
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

// Simple component for showing a message box instead of alert()
const MessageBox = ({ message, onClose }) => {
    if (!message) return null;
    return (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
            <div className="bg-white text-slate-900 rounded-lg shadow-2xl p-6 max-w-sm w-full mx-auto text-center">
                <p className="text-xl font-bold mb-4">{message}</p>
                <button
                    onClick={onClose}
                    className="bg-purple-600 text-white font-bold py-2 px-6 rounded-full hover:bg-purple-700 transition duration-300"
                >
                    ตกลง
                </button>
            </div>
        </div>
    );
};

// Main App component
const App = () => {
    // Function to check if the screen is mobile size
    const checkIsMobile = () => window.innerWidth <= 768;
    // State for screen size check
    const [isMobile, setIsMobile] = useState(checkIsMobile());

    // State for Firebase and authentication
    const [dbInstance, setDbInstance] = useState(null);
    const [authInstance, setAuthInstance] = useState(null);
    const [userId, setUserId] = useState(null);
    const [isAuthReady, setIsAuthReady] = useState(false);

    // State for game
    const [gameState, setGameState] = useState({
        roomCode: '',
        roomStatus: 'waiting',
        players: [],
        objective: '',
        round: 0,
        hostId: null,
        myCard: null,
        clues: {},
        isRevealed: false,
        chatMessages: [],
        error: null,
    });
    const [playerInput, setPlayerInput] = useState({ name: '', roomCode: '' });
    const [myClue, setMyClue] = useState('');
    const [chatInput, setChatInput] = useState('');
    const [activeRoomId, setActiveRoomId] = useState(null);
    const [allRooms, setAllRooms] = useState([]);
    const [showRooms, setShowRooms] = useState(true);
    const [messageBox, setMessageBox] = useState(null);

    // Objective cards data
    const objectiveCards = [
        "สิ่งที่น่ารักที่สุดไปหาน้อยที่สุด",
        "สิ่งที่อันตรายที่สุดไปหาน้อยที่สุด",
        "สิ่งที่เก่าแก่ที่สุดไปหาน้อยที่สุด",
        "สิ่งที่หนักที่สุดไปหาน้อยที่สุด",
        "สิ่งที่ทำให้หัวใจเต้นแรงที่สุดไปหาน้อยที่สุด",
        "สิ่งที่กินง่ายที่สุดไปหายากที่สุด",
    ];
    
    // --- Responsive Design Setup ---
    useEffect(() => {
        const handleResize = () => {
            setIsMobile(checkIsMobile());
        };
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    // --- Firebase & Auth Setup ---
    useEffect(() => {
        const initializeFirebase = async () => {
            try {
                const auth = getAuth(app);
                if (initialAuthToken) {
                    await signInWithCustomToken(auth, initialAuthToken);
                } else {
                    await signInAnonymously(auth);
                }
                onAuthStateChanged(auth, (user) => {
                    if (user) {
                        setUserId(user.uid);
                        setIsAuthReady(true);
                    } else {
                        console.log("No user is signed in.");
                        setUserId(crypto.randomUUID());
                        setIsAuthReady(true);
                    }
                    setDbInstance(db);
                    setAuthInstance(auth);
                });
            } catch (error) {
                console.error("Error during Firebase initialization:", error);
                setMessageBox(`เกิดข้อผิดพลาดในการเชื่อมต่อ: ${error.message}`);
                setIsAuthReady(true);
            }
        };
        initializeFirebase();
    }, []);

    // --- Firestore Listeners ---
    useEffect(() => {
        // Only set up listeners if Firebase is ready
        if (!isAuthReady || !dbInstance) return;

        // Listener for all available rooms
        const roomsRef = collection(dbInstance, `/artifacts/${appId}/public/data/games`);
        const q = query(roomsRef);
        const unsubscribeRooms = onSnapshot(q, (snapshot) => {
            const rooms = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            setAllRooms(rooms);
        }, (error) => {
            console.error("Error fetching rooms:", error);
            setMessageBox(`เกิดข้อผิดพลาดในการโหลดห้อง: ${error.message}`);
        });

        // Listener for the active game room
        let unsubscribeGame;
        if (activeRoomId) {
            const gameDocRef = doc(dbInstance, `/artifacts/${appId}/public/data/games/${activeRoomId}`);
            unsubscribeGame = onSnapshot(gameDocRef, (docSnap) => {
                if (docSnap.exists()) {
                    const data = docSnap.data();
                    setGameState(prev => ({
                        ...prev,
                        ...data,
                        myCard: data.players.find(p => p.id === userId)?.cardValue || null,
                    }));
                } else {
                    console.log("Room no longer exists.");
                    setMessageBox("ห้องที่คุณเข้าร่วมไม่มีอยู่แล้ว");
                    setActiveRoomId(null);
                    setGameState({
                        roomCode: '', roomStatus: 'waiting', players: [], objective: '', round: 0,
                        hostId: null, myCard: null, clues: {}, isRevealed: false, chatMessages: [], error: null,
                    });
                }
            }, (error) => {
                console.error("Error fetching game state:", error);
                setMessageBox(`เกิดข้อผิดพลาดในการโหลดสถานะเกม: ${error.message}`);
            });
        }

        // Clean up listeners on component unmount or state change
        return () => {
            unsubscribeRooms();
            if (unsubscribeGame) {
                unsubscribeGame();
            }
        };
    }, [isAuthReady, dbInstance, activeRoomId, userId]);

    // --- Game Logic Functions ---
    const generateRoomId = () => {
        const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
        let result = '';
        for (let i = 0; i < 4; i++) {
            result += characters.charAt(Math.floor(Math.random() * characters.length));
        }
        return result;
    };

    const handleCreateRoom = async () => {
        if (!userId) return setMessageBox("กรุณารอสักครู่เพื่อตรวจสอบผู้ใช้งาน");
        const roomCode = generateRoomId();
        const roomDocRef = doc(dbInstance, `/artifacts/${appId}/public/data/games/${roomCode}`);
        
        try {
            // Check if room code already exists to avoid collision (unlikely but possible)
            const docSnap = await getDoc(roomDocRef);
            if (docSnap.exists()) {
                handleCreateRoom(); // Retry
                return;
            }

            const initialPlayer = { id: userId, name: playerInput.name || `ผู้เล่น ${Math.floor(Math.random() * 1000)}`, cardValue: null, status: 'playing', clue: '' };
            await setDoc(roomDocRef, {
                roomCode: roomCode,
                roomStatus: 'waiting',
                players: [initialPlayer],
                objective: '',
                round: 0,
                hostId: userId,
                clues: {},
                isRevealed: false,
                chatMessages: [{ sender: 'System', message: `${initialPlayer.name} ได้สร้างห้องแล้ว!` }],
            });
            setActiveRoomId(roomCode);
        } catch (error) {
            console.error("Error creating room:", error);
            setMessageBox(`เกิดข้อผิดพลาดในการสร้างห้อง: ${error.message}`);
        }
    };

    const handleJoinRoom = async (roomCode) => {
        if (!userId) return setMessageBox("กรุณารอสักครู่เพื่อตรวจสอบผู้ใช้งาน");
        const docRef = doc(dbInstance, `/artifacts/${appId}/public/data/games/${roomCode}`);

        try {
            const docSnap = await getDoc(docRef);
            if (docSnap.exists()) {
                const roomData = docSnap.data();
                if (roomData.players.some(p => p.id === userId)) {
                    setMessageBox("คุณอยู่ในห้องนี้แล้ว");
                    setActiveRoomId(roomCode);
                    return;
                }
                const newPlayer = { id: userId, name: playerInput.name || `ผู้เล่น ${Math.floor(Math.random() * 1000)}`, cardValue: null, status: 'playing', clue: '' };
                const newPlayersList = [...roomData.players, newPlayer];
                const newChat = [...roomData.chatMessages, { sender: 'System', message: `${newPlayer.name} ได้เข้าร่วมห้องแล้ว` }];

                await updateDoc(docRef, {
                    players: newPlayersList,
                    chatMessages: newChat,
                });
                setActiveRoomId(roomCode);
            } else {
                setMessageBox("ไม่พบห้องที่ต้องการเข้าร่วม");
            }
        } catch (error) {
            console.error("Error joining room:", error);
            setMessageBox(`เกิดข้อผิดพลาดในการเข้าร่วมห้อง: ${error.message}`);
        }
    };

    const handleStartRound = async () => {
        if (!activeRoomId || gameState.roomStatus === 'playing') return;
        const gameDocRef = doc(dbInstance, `/artifacts/${appId}/public/data/games/${activeRoomId}`);

        try {
            const currentPlayers = gameState.players;
            const newRound = gameState.round + 1;
            const newObjective = objectiveCards[Math.floor(Math.random() * objectiveCards.length)];

            // Shuffle and deal cards (for simplicity, use numbers 1-100)
            const allCards = Array.from({ length: 100 }, (_, i) => i + 1);
            allCards.sort(() => Math.random() - 0.5);

            const updatedPlayers = currentPlayers.map((player, index) => ({
                ...player,
                cardValue: allCards[index],
                clue: '',
            }));

            const newChat = [...gameState.chatMessages, { sender: 'System', message: `รอบที่ ${newRound} เริ่มแล้ว! โจทย์คือ: "${newObjective}"` }];

            await updateDoc(gameDocRef, {
                roomStatus: 'playing',
                players: updatedPlayers,
                objective: newObjective,
                round: newRound,
                clues: {},
                isRevealed: false,
                chatMessages: newChat,
            });
        } catch (error) {
            console.error("Error starting round:", error);
            setMessageBox(`เกิดข้อผิดพลาดในการเริ่มรอบ: ${error.message}`);
        }
    };

    const handleSubmitClue = async () => {
        if (!activeRoomId || !myClue || gameState.roomStatus !== 'playing' || gameState.clues[userId]) {
            return;
        }
        const gameDocRef = doc(dbInstance, `/artifacts/${appId}/public/data/games/${activeRoomId}`);

        try {
            const newClues = {
                ...gameState.clues,
                [userId]: myClue,
            };
            const updatedPlayers = gameState.players.map(p => p.id === userId ? { ...p, clue: myClue } : p);
            
            const newChat = [...gameState.chatMessages, { sender: gameState.players.find(p => p.id === userId)?.name, message: `ให้คำใบ้แล้ว` }];
            
            await updateDoc(gameDocRef, {
                clues: newClues,
                players: updatedPlayers,
                chatMessages: newChat,
            });
            setMyClue('');
        } catch (error) {
            console.error("Error submitting clue:", error);
            setMessageBox(`เกิดข้อผิดพลาดในการส่งคำใบ้: ${error.message}`);
        }
    };

    const handleRevealCards = async () => {
        if (!activeRoomId || gameState.roomStatus !== 'playing' || gameState.isRevealed) return;
        const gameDocRef = doc(dbInstance, `/artifacts/${appId}/public/data/games/${activeRoomId}`);

        try {
            const sortedPlayers = [...gameState.players].sort((a, b) => a.cardValue - b.cardValue);
            const sortedNames = sortedPlayers.map(p => p.name).join(', ');

            const newChat = [...gameState.chatMessages, { sender: 'System', message: `เฉลยแล้ว! ลำดับที่ถูกต้องคือ: ${sortedNames}` }];

            await updateDoc(gameDocRef, {
                isRevealed: true,
                roomStatus: 'revealing',
                chatMessages: newChat,
            });
        } catch (error) {
            console.error("Error revealing cards:", error);
            setMessageBox(`เกิดข้อผิดพลาดในการเฉลยการ์ด: ${error.message}`);
        }
    };

    const handleNextRound = async () => {
        if (!activeRoomId || gameState.roomStatus !== 'revealing') return;
        const gameDocRef = doc(dbInstance, `/artifacts/${appId}/public/data/games/${activeRoomId}`);

        try {
            await updateDoc(gameDocRef, {
                roomStatus: 'waiting',
                players: gameState.players.map(p => ({ ...p, cardValue: null, clue: '' })),
                clues: {},
                isRevealed: false,
                objective: '',
            });
        } catch (error) {
            console.error("Error moving to next round:", error);
            setMessageBox(`เกิดข้อผิดพลาดในการเริ่มรอบถัดไป: ${error.message}`);
        }
    };

    const handleSendChat = async () => {
        if (!chatInput || !activeRoomId) return;
        const gameDocRef = doc(dbInstance, `/artifacts/${appId}/public/data/games/${activeRoomId}`);

        try {
            const senderName = gameState.players.find(p => p.id === userId)?.name || 'Guest';
            const newChat = [...gameState.chatMessages, { sender: senderName, message: chatInput }];
            await updateDoc(gameDocRef, {
                chatMessages: newChat,
            });
            setChatInput('');
        } catch (error) {
            console.error("Error sending chat:", error);
        }
    };

    // --- Render Functions ---
    const renderLobby = () => (
        <div className="flex flex-col h-full">
            <h2 className="text-3xl font-bold mb-4 text-center text-purple-200">ห้องเกม</h2>
            <div className="bg-slate-800 p-6 rounded-lg shadow-lg flex-grow overflow-y-auto mb-4">
                <h3 className="text-xl font-semibold mb-2 text-purple-400">ผู้เล่นในห้อง</h3>
                <ul className="space-y-2 text-purple-300">
                    {gameState.players.map(player => (
                        <li key={player.id} className="bg-slate-700 p-3 rounded-md flex items-center justify-between">
                            <span>
                                <User className="inline-block mr-2 text-purple-400" size={16} />
                                {player.name}
                                {player.id === gameState.hostId && <span className="ml-2 bg-purple-500 text-white text-xs font-bold px-2 py-1 rounded-full">เจ้าของห้อง</span>}
                            </span>
                            {player.id === userId && <span className="text-sm text-purple-300"> (คุณ)</span>}
                        </li>
                    ))}
                </ul>
            </div>
            {gameState.hostId === userId && (
                <button
                    onClick={handleStartRound}
                    className="bg-purple-600 text-white font-bold py-3 px-6 rounded-full w-full hover:bg-purple-700 transition duration-300 flex items-center justify-center space-x-2"
                >
                    <Play size={20} />
                    <span>เริ่มเกม</span>
                </button>
            )}
        </div>
    );

    const renderPlaying = () => (
        <div className="flex flex-col h-full">
            <h2 className="text-2xl font-bold mb-2 text-center text-purple-200">รอบที่ {gameState.round}</h2>
            <div className="text-center mb-4 p-4 rounded-lg bg-slate-800">
                <h3 className="text-xl font-semibold text-purple-400">โจทย์:</h3>
                <p className="text-3xl font-extrabold text-purple-100">{gameState.objective}</p>
            </div>
            <div className="flex-grow overflow-y-auto p-4 rounded-lg bg-slate-800 mb-4">
                <div className="text-center mb-4">
                    <p className="text-xl font-semibold text-purple-400">การ์ดของคุณคือ:</p>
                    <p className="text-6xl font-black text-purple-500 bg-slate-900 rounded-lg py-8 my-2">
                        {gameState.myCard}
                    </p>
                </div>
                <div className="my-6">
                    <p className="text-xl font-semibold text-purple-400 mb-2">คำใบ้จากผู้เล่นคนอื่นๆ:</p>
                    <ul className="space-y-3">
                        {gameState.players
                            .filter(p => p.id !== userId && p.clue)
                            .map(player => (
                                <li key={player.id} className="bg-slate-700 p-4 rounded-lg">
                                    <span className="font-bold text-purple-300">{player.name}: </span>
                                    <span className="text-purple-100">{player.clue}</span>
                                </li>
                            ))}
                        {gameState.players.length === 1 && (
                            <li className="text-center text-purple-300 italic">รอผู้เล่นคนอื่นให้คำใบ้</li>
                        )}
                        {!gameState.players.some(p => p.clue && p.id !== userId) && (
                            <li className="text-center text-purple-300 italic">ยังไม่มีคำใบ้...</li>
                        )}
                    </ul>
                </div>
                <div className="my-6">
                    <label htmlFor="my-clue" className="text-xl font-semibold text-purple-400 mb-2 block">คำใบ้ของคุณ:</label>
                    <div className="flex space-x-2">
                        <input
                            id="my-clue"
                            type="text"
                            value={myClue}
                            onChange={(e) => setMyClue(e.target.value)}
                            className="flex-grow bg-slate-700 text-purple-100 p-3 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
                            placeholder="เขียนคำใบ้ของคุณที่นี่..."
                            disabled={!!gameState.clues[userId]}
                        />
                        <button
                            onClick={handleSubmitClue}
                            className="bg-purple-600 text-white p-3 rounded-lg hover:bg-purple-700 transition duration-300 disabled:bg-slate-500"
                            disabled={!myClue || !!gameState.clues[userId]}
                        >
                            <Send size={20} />
                        </button>
                    </div>
                </div>
            </div>
            {gameState.hostId === userId && (
                <button
                    onClick={handleRevealCards}
                    className="bg-red-600 text-white font-bold py-3 px-6 rounded-full w-full hover:bg-red-700 transition duration-300 disabled:bg-slate-500 mt-4"
                    disabled={Object.keys(gameState.clues).length !== gameState.players.length}
                >
                    เฉลยการ์ด
                </button>
            )}
        </div>
    );

    const renderRevealing = () => {
        const sortedPlayers = [...gameState.players].sort((a, b) => a.cardValue - b.cardValue);
        return (
            <div className="flex flex-col h-full">
                <h2 className="text-3xl font-bold mb-4 text-center text-purple-200">เฉลยแล้ว!</h2>
                <div className="bg-slate-800 p-6 rounded-lg shadow-lg flex-grow overflow-y-auto mb-4">
                    <p className="text-xl font-semibold mb-4 text-purple-400 text-center">โจทย์: {gameState.objective}</p>
                    <ul className="space-y-4">
                        {sortedPlayers.map((player, index) => (
                            <li key={player.id} className="bg-slate-700 p-4 rounded-lg flex items-center justify-between">
                                <span className="font-bold text-lg text-purple-200 mr-4">{index + 1}.</span>
                                <div className="flex flex-grow flex-col">
                                    <span className="font-bold text-purple-300">{player.name}</span>
                                    <span className="text-purple-100 text-sm">คำใบ้: {player.clue}</span>
                                </div>
                                <span className="text-3xl font-black text-purple-500">{player.cardValue}</span>
                            </li>
                        ))}
                    </ul>
                </div>
                {gameState.hostId === userId && (
                    <button
                        onClick={handleNextRound}
                        className="bg-purple-600 text-white font-bold py-3 px-6 rounded-full w-full hover:bg-purple-700 transition duration-300 mt-4"
                    >
                        รอบต่อไป
                    </button>
                )}
            </div>
        );
    };

    const renderChatBox = () => (
        <div className="flex flex-col h-full bg-slate-800 p-4 rounded-lg shadow-lg">
            <h3 className="text-lg font-bold text-purple-400 mb-2 flex items-center space-x-2">
                <MessageCircle size={20} />
                <span>แชทในห้อง</span>
            </h3>
            <div className="flex-grow overflow-y-auto mb-4 border-b border-slate-700 pb-2">
                {gameState.chatMessages.map((msg, index) => (
                    <div key={index} className="mb-2">
                        <span className="font-bold text-purple-300">{msg.sender}: </span>
                        <span className="text-purple-100 break-words">{msg.message}</span>
                    </div>
                ))}
            </div>
            <div className="flex space-x-2">
                <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyPress={(e) => { if (e.key === 'Enter') handleSendChat(); }}
                    className="flex-grow bg-slate-700 text-purple-100 p-3 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
                    placeholder="พิมพ์ข้อความ..."
                    disabled={!activeRoomId}
                />
                <button
                    onClick={handleSendChat}
                    className="bg-purple-600 text-white p-3 rounded-lg hover:bg-purple-700 transition duration-300 disabled:bg-slate-500"
                    disabled={!activeRoomId}
                >
                    <Send size={20} />
                </button>
            </div>
        </div>
    );

    const renderRoomList = () => (
        <div className="bg-slate-800 p-6 rounded-lg shadow-lg flex-grow overflow-y-auto">
            <h3 className="text-xl font-bold text-purple-400 mb-4">ห้องที่สร้างไว้</h3>
            {allRooms.length > 0 ? (
                <ul className="space-y-4">
                    {allRooms.map(room => (
                        <li key={room.id} className="bg-slate-700 p-4 rounded-lg flex flex-col sm:flex-row justify-between items-start sm:items-center">
                            <div>
                                <p className="font-bold text-purple-200">รหัสห้อง: <span className="text-xl font-black text-purple-400">{room.roomCode}</span></p>
                                <p className="text-sm text-purple-300">ผู้เล่น: {room.players.length} คน</p>
                            </div>
                            <button
                                onClick={() => handleJoinRoom(room.roomCode)}
                                className="mt-2 sm:mt-0 bg-blue-600 text-white font-bold py-2 px-4 rounded-full hover:bg-blue-700 transition duration-300"
                            >
                                เข้าร่วม
                            </button>
                        </li>
                    ))}
                </ul>
            ) : (
                <p className="text-center text-purple-300 italic">ยังไม่มีห้องเกมที่สร้างขึ้น</p>
            )}
        </div>
    );

    if (!isAuthReady) {
        return (
            <div className="bg-slate-900 text-purple-100 min-h-screen flex items-center justify-center p-4">
                <p className="text-2xl font-bold animate-pulse">กำลังโหลด...</p>
            </div>
        );
    }

    return (
        <div className="bg-slate-900 text-purple-100 min-h-screen flex flex-col p-4 font-sans">
            <div className="max-w-7xl mx-auto w-full">
                <header className="text-center py-6 mb-8 rounded-lg shadow-xl bg-slate-800">
                    <h1 className="text-4xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-purple-400 to-pink-600">
                        เกมการ์ด ITO
                    </h1>
                    <p className="text-lg font-light text-purple-300 mt-2">เล่นเกมเดาใจกับเพื่อนๆ!</p>
                </header>

                <main className="flex flex-col lg:flex-row space-y-8 lg:space-y-0 lg:space-x-8">
                    <div className="lg:w-2/3 flex flex-col space-y-8">
                        {/* Room Creation and Joining section */}
                        {!activeRoomId && (
                            <div className="bg-slate-800 p-6 rounded-lg shadow-lg">
                                <h2 className="text-2xl font-bold mb-4 text-purple-200">สร้างหรือเข้าร่วมห้อง</h2>
                                <p className="text-purple-300 mb-4">รหัสผู้ใช้ของคุณ: <span className="font-mono text-xs break-all bg-slate-700 p-1 rounded-sm">{userId}</span></p>
                                <div className="space-y-4">
                                    <input
                                        type="text"
                                        placeholder="ชื่อเล่นของคุณ"
                                        value={playerInput.name}
                                        onChange={(e) => setPlayerInput({ ...playerInput, name: e.target.value })}
                                        className="w-full p-3 rounded-lg bg-slate-700 text-purple-100 focus:outline-none focus:ring-2 focus:ring-purple-500"
                                    />
                                    <div className="flex flex-col sm:flex-row sm:space-x-4 space-y-4 sm:space-y-0">
                                        <button
                                            onClick={handleCreateRoom}
                                            className="w-full sm:w-1/2 bg-purple-600 text-white font-bold py-3 px-6 rounded-full hover:bg-purple-700 transition duration-300 flex items-center justify-center space-x-2"
                                        >
                                            <PlusCircle size={20} />
                                            <span>สร้างห้องใหม่</span>
                                        </button>
                                        <div className="flex w-full sm:w-1/2 space-x-2">
                                            <input
                                                type="text"
                                                placeholder="รหัสห้อง"
                                                maxLength="4"
                                                value={playerInput.roomCode}
                                                onChange={(e) => setPlayerInput({ ...playerInput, roomCode: e.target.value.toUpperCase() })}
                                                className="flex-grow p-3 rounded-lg bg-slate-700 text-purple-100 text-center focus:outline-none focus:ring-2 focus:ring-purple-500"
                                            />
                                            <button
                                                onClick={() => handleJoinRoom(playerInput.roomCode)}
                                                className="bg-blue-600 text-white font-bold py-3 px-6 rounded-full hover:bg-blue-700 transition duration-300 flex items-center justify-center"
                                                disabled={playerInput.roomCode.length !== 4}
                                            >
                                                <Key size={20} />
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}
                        
                        {/* Game/Lobby Display */}
                        {activeRoomId ? (
                            <div className="flex-grow bg-slate-800 p-6 rounded-lg shadow-lg">
                                {gameState.roomStatus === 'waiting' && renderLobby()}
                                {gameState.roomStatus === 'playing' && renderPlaying()}
                                {gameState.roomStatus === 'revealing' && renderRevealing()}
                            </div>
                        ) : (
                            <div className="bg-slate-800 p-6 rounded-lg shadow-lg">
                                <div className="flex justify-between items-center mb-4">
                                    <h2 className="text-2xl font-bold text-purple-200">
                                        ห้องเกมที่เปิดอยู่
                                    </h2>
                                    <button
                                        onClick={() => setShowRooms(!showRooms)}
                                        className="bg-slate-700 text-purple-300 p-2 rounded-full hover:bg-slate-600 transition"
                                    >
                                        {showRooms ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
                                    </button>
                                </div>
                                {showRooms && renderRoomList()}
                            </div>
                        )}
                    </div>
                    {/* Chat Box and Game Info on the side */}
                    <div className={`lg:w-1/3 flex flex-col space-y-8 ${isMobile && activeRoomId ? 'h-96' : ''}`}>
                        {activeRoomId && renderChatBox()}
                    </div>
                </main>
                <MessageBox message={messageBox} onClose={() => setMessageBox(null)} />
            </div>
        </div>
    );
};

export default App;

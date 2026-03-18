import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { Send, Activity, AlertCircle, User, Lock, Mail, LogOut, MapPin, HeartPulse, X, Camera, Mic } from 'lucide-react';
import { Wrapper, Status } from '@googlemaps/react-wrapper';
import Tesseract from 'tesseract.js';

const API_URL = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? "http://localhost:5000" : "");

export default function App() {
  const [token, setToken] = useState(localStorage.getItem('token'));
  const [user, setUser] = useState(JSON.parse(localStorage.getItem('user')));
  const [isLoginView, setIsLoginView] = useState(true);

  // Auth Form State
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '' });
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  // Chat State
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [chatId, setChatId] = useState(null);
  const messagesEndRef = useRef(null);

  // UI Modal State
  const [showMap, setShowMap] = useState(false);
  const [showDashboard, setShowDashboard] = useState(false);
  const mapRef = useRef(null);

  // BMI Calculator State
  const [weight, setWeight] = useState('');
  const [height, setHeight] = useState('');
  const [bmiResult, setBmiResult] = useState(null);

  // OCR State
  const [isScanning, setIsScanning] = useState(false);

  // Voice State
  const [isListening, setIsListening] = useState(false);
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const recognition = SpeechRecognition ? new SpeechRecognition() : null;

  // Auto-scroll chat
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (token) scrollToBottom();
  }, [messages, isTyping, token]);

  // Load Initial Greeting
  useEffect(() => {
    if (token && messages.length === 0) {
      setMessages([{
        role: 'assistant',
        content: `Hello ${user?.name || ''}! I am your AI Health Assistant. Please tell me about your symptoms. \n\n**Note: This is not a medical diagnosis. In a medical emergency, please call your local emergency services immediately.**`,
        timestamp: new Date().toISOString()
      }]);
    }
  }, [token]);

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);

    try {
      const endpoint = isLoginView ? '/api/auth/login' : '/api/auth/register';
      const res = await axios.post(`${API_URL}${endpoint}`, authForm);

      if (isLoginView) {
        localStorage.setItem('token', res.data.token);
        localStorage.setItem('user', JSON.stringify(res.data.user));
        setToken(res.data.token);
        setUser(res.data.user);
      } else {
        // Automatically switch to login on successful registration
        setIsLoginView(true);
        setAuthError("Registration successful! Please login.");
      }
    } catch (err) {
      setAuthError(err.response?.data?.error || "Authentication failed");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setToken(null);
    setUser(null);
    setMessages([]);
    setChatId(null);
  };

  const handleSend = async () => {
    if (!input.trim()) return;

    const userMessage = { role: 'user', content: input, timestamp: new Date().toISOString() };
    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setIsTyping(true);

    try {
      // Send to Backend
      const response = await axios.post(`${API_URL}/api/chat`, {
        chatId,
        message: userMessage.content,
        userId: user?.id || 'anonymous'
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });

      const { reply, chatId: newChatId } = response.data;
      if (newChatId && !chatId) setChatId(newChatId);

      setMessages(prev => [...prev, { role: 'assistant', content: reply, timestamp: new Date().toISOString() }]);
    } catch (error) {
      console.error("Chat Error:", error);
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: "I'm having trouble connecting to the server. Please try again later.",
        timestamp: new Date().toISOString()
      }]);
    } finally {
      setIsTyping(false);
    }
  };

  const formatMessageText = (text) => {
    const lines = text.split('\n');
    return lines.map((line, idx) => {
      if (line.startsWith('### ')) return <h3 key={idx}>{line.substring(4)}</h3>;
      if (line.startsWith('## ')) return <h3 key={idx}>{line.substring(3)}</h3>;
      if (line.startsWith('# ')) return <h3 key={idx}>{line.substring(2)}</h3>;
      if (line.startsWith('- ') || line.startsWith('* ')) return <li key={idx} style={{ marginLeft: '20px' }}>{line.substring(2)}</li>;
      if (line.trim() === '') return <br key={idx} />;

      const boldParts = line.split(/\*\*(.*?)\*\*/g);
      if (boldParts.length > 1) {
        return (
          <span key={idx} style={{ display: 'block', marginBottom: '5px' }}>
            {boldParts.map((part, index) =>
              index % 2 === 1 ? <strong key={index}>{part}</strong> : part
            )}
          </span>
        );
      }
      return <span key={idx} style={{ display: 'block', marginBottom: '5px' }}>{line}</span>;
    });
  };

  const calculateBMI = () => {
    if (weight && height) {
      const hInMeters = height / 100;
      const bmi = (weight / (hInMeters * hInMeters)).toFixed(1);
      let status = "Normal";
      if (bmi < 18.5) status = "Underweight";
      else if (bmi >= 25 && bmi < 29.9) status = "Overweight";
      else if (bmi >= 30) status = "Obese";
      setBmiResult({ value: bmi, label: status });
    }
  };

  const handleOCR = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setIsScanning(true);
    setInput('Scanning prescription... Please wait 😊');

    try {
      const { data: { text } } = await Tesseract.recognize(file, 'eng');
      
      if (text.trim()) {
        setInput(`I scanned my medical document that says: \n"${text.trim()}"\n\nWhat does this mean in simple terms?`);
      } else {
        setInput('Could not detect any text from this image.');
      }
    } catch (error) {
      console.error('OCR Error:', error);
      setInput('Error scanning document.');
    } finally {
      setIsScanning(false);
      e.target.value = ''; // Reset file input
    }
  };

  const toggleVoice = () => {
    if (!recognition) {
      alert("Your browser does not support Voice Recognition. Please try Chrome or Edge.");
      return;
    }

    if (isListening) {
      recognition.stop();
      setIsListening(false);
      return;
    }

    recognition.lang = 'en-US';
    recognition.interimResults = false;
    
    // We only need the final complete transcript
    recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      setInput(prev => (prev ? prev + ' ' : '') + transcript);
      setIsListening(false);
    };

    recognition.onerror = (event) => {
      console.error("Speech Error:", event.error);
      setIsListening(false);
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognition.start();
    setIsListening(true);
  };

  const MapRender = (status) => {
    if (status === Status.LOADING) return <h3>Loading map...</h3>;
    if (status === Status.FAILURE) return <h3>Error loading map</h3>;
    return null;
  };

  const MapComponent = () => {
    useEffect(() => {
      if (mapRef.current && window.google) {
        // Default to a generic location, or use Geolocation API here in a real app
        const center = { lat: 40.7128, lng: -74.0060 }; // New York Example
        const map = new window.google.maps.Map(mapRef.current, {
          center,
          zoom: 13,
          styles: [
            { elementType: "geometry", stylers: [{ color: "#242f3e" }] },
            { elementType: "labels.text.stroke", stylers: [{ color: "#242f3e" }] },
            { elementType: "labels.text.fill", stylers: [{ color: "#746855" }] },
          ]
        });

        // Initialize Places service
        const service = new window.google.maps.places.PlacesService(map);

        // Search for nearby hospitals
        service.nearbySearch({
          location: center,
          radius: 5000,
          type: ['hospital']
        }, (results, status) => {
          if (status === window.google.maps.places.PlacesServiceStatus.OK) {
            results.forEach(place => {
              new window.google.maps.Marker({
                map,
                position: place.geometry.location,
                title: place.name,
                icon: "http://maps.google.com/mapfiles/ms/icons/red-dot.png"
              });
            });
          }
        });
      }
    }, []);

    return <div ref={mapRef} style={{ width: '100%', height: '400px', borderRadius: '15px' }} />;
  };

  // --- Render Authentication View ---
  if (!token) {
    return (
      <div className="auth-page-wrapper">
        <div className="auth-left-panel">
          <div className="auth-branding">
            <Activity color="#00d2ff" size={64} className="auth-logo" />
            <h1>HealthBot AI</h1>
            <p className="auth-subtitle">Your Personal Intelligent Medical Assistant</p>
            
            <div className="auth-features">
              <div className="auth-feature-item">
                <HeartPulse size={24} color="#00d2ff" />
                <span>Analyze your symptoms instantly</span>
              </div>
              <div className="auth-feature-item">
                <Camera size={24} color="#00d2ff" />
                <span>Scan medical documents & prescriptions</span>
              </div>
              <div className="auth-feature-item">
                <MapPin size={24} color="#00d2ff" />
                <span>Locate nearby emergency hospitals</span>
              </div>
              <div className="auth-feature-item">
                <Mic size={24} color="#00d2ff" />
                <span>Voice-activated chatbot support</span>
              </div>
            </div>
          </div>
        </div>

        <div className="auth-right-panel">
          <div className="auth-card">
            <div className="auth-header">
              <h2>{isLoginView ? 'Welcome Back' : 'Create Account'}</h2>
              <p>{isLoginView ? 'Login to continue your consultations' : 'Sign up to securely save your health history'}</p>
            </div>

            {authError && <div className="error-message">{authError}</div>}

            <form className="auth-form" onSubmit={handleAuthSubmit}>
              {!isLoginView && (
                <div className="input-group">
                  <User size={20} />
                  <input
                    type="text"
                    placeholder="Full Name"
                    className="auth-input"
                    value={authForm.name}
                    onChange={e => setAuthForm({ ...authForm, name: e.target.value })}
                    required
                  />
                </div>
              )}

              <div className="input-group">
                <Mail size={20} />
                <input
                  type="email"
                  placeholder="Email Address"
                  className="auth-input"
                  value={authForm.email}
                  onChange={e => setAuthForm({ ...authForm, email: e.target.value })}
                  required
                />
              </div>

              <div className="input-group">
                <Lock size={20} />
                <input
                  type="password"
                  placeholder="Password"
                  className="auth-input"
                  value={authForm.password}
                  onChange={e => setAuthForm({ ...authForm, password: e.target.value })}
                  required
                />
              </div>

              <button type="submit" className="auth-btn" disabled={authLoading}>
                {authLoading ? 'Loading...' : (isLoginView ? 'Login' : 'Sign Up')}
              </button>
            </form>

            <div className="auth-toggle">
              {isLoginView ? 'New here? ' : 'Already have an account? '}
              <span onClick={() => { setIsLoginView(!isLoginView); setAuthError(''); setAuthForm({ name: '', email: '', password: '' }) }}>
                {isLoginView ? 'Sign Up' : 'Login'}
              </span>
            </div>
          </div>
          
        </div>
        
        <footer className="auth-footer">
          <p>&copy; {new Date().getFullYear()} HealthBot AI. All Rights Reserved.</p>
          <div className="footer-links">
            <span>Privacy Policy</span>
            <span>Terms of Service</span>
            <span>Contact Support</span>
          </div>
        </footer>
      </div>
    );
  }

  // --- Render Chat Interface ---
  return (
    <div className="app-container">
      {/* Header */}
      <header className="header">
        <div className="header-title">
          <Activity color="#00d2ff" size={28} />
          <span>HealthBot AI</span>
        </div>
        <div className="header-right">
          <div className="disclaimer">
            <AlertCircle size={14} style={{ display: 'inline', marginRight: '5px', verticalAlign: 'middle' }} />
            Not a medical diagnosis
          </div>
          <div className="user-badge">{user?.name}</div>
          <button onClick={handleLogout} className="logout-btn" title="Logout">
            <LogOut size={16} />
          </button>
        </div>
      </header>

      {/* Floating Action Buttons for Features */}
      <div className="action-buttons">
        <button className="fab" onClick={() => setShowMap(true)} title="Find Nearby Hospitals">
          <MapPin size={24} />
        </button>
        <button className="fab" onClick={() => setShowDashboard(true)} title="Health Dashboard">
          <HeartPulse size={24} />
        </button>
      </div>

      {/* Hospital Map Modal */}
      {showMap && (
        <div className="modal-overlay" onClick={() => setShowMap(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()}>
            <button className="close-modal" onClick={() => setShowMap(false)}><X size={24} /></button>
            <h2 style={{ marginBottom: '20px', color: '#fff' }}>Nearby Hospitals</h2>
            <Wrapper apiKey="AIzaSyBgL2WYdlRjwmmkBvvwh3Uidy8LjnyrGI0" render={MapRender} libraries={["places"]}>
              <MapComponent />
            </Wrapper>
            <p style={{ marginTop: '10px', fontSize: '0.8rem', color: '#888' }}>
              *This is a demonstration map using Google Maps API. Add an API key in the code to make it fully functional.
            </p>
          </div>
        </div>
      )}

      {/* Health Dashboard Modal */}
      {showDashboard && (
        <div className="modal-overlay" onClick={() => setShowDashboard(false)}>
          <div className="modal-content bmi-calc" onClick={e => e.stopPropagation()}>
            <button className="close-modal" onClick={() => setShowDashboard(false)}><X size={24} /></button>
            <h2 style={{ marginBottom: '20px', color: '#fff' }}>Health Dashboard</h2>

            <h3 style={{ marginBottom: '10px', color: 'var(--accent-color)' }}>BMI Calculator</h3>
            <input
              type="number"
              placeholder="Weight (kg)"
              className="auth-input"
              value={weight}
              onChange={e => setWeight(e.target.value)}
            />
            <input
              type="number"
              placeholder="Height (cm)"
              className="auth-input"
              value={height}
              onChange={e => setHeight(e.target.value)}
            />
            <button className="auth-btn" style={{ width: '100%' }} onClick={calculateBMI}>Calculate BMI</button>

            {bmiResult && (
              <div style={{ marginTop: '20px', padding: '15px', background: 'rgba(0, 210, 255, 0.1)', borderRadius: '10px', textAlign: 'center' }}>
                <div style={{ fontSize: '2rem', fontWeight: 'bold', color: '#fff' }}>{bmiResult.value}</div>
                <div style={{ color: 'var(--accent-color)', fontWeight: '600' }}>{bmiResult.label}</div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Chat Area */}
      <div className="chat-window">
        {messages.map((msg, index) => (
          <div key={index} className={`message ${msg.role === 'user' ? 'user' : 'bot'}`}>
            {formatMessageText(msg.content)}
          </div>
        ))}

        {isTyping && (
          <div className="message bot">
            <div className="typing-indicator">
              <div className="dot"></div>
              <div className="dot"></div>
              <div className="dot"></div>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input Area */}
      <div className="input-area">
        <label className={`ocr-btn ${isScanning ? 'scanning' : ''}`} title="Scan Prescription">
          <input 
            type="file" 
            accept="image/*" 
            style={{ display: 'none' }} 
            onChange={handleOCR}
            disabled={isScanning || isTyping}
          />
          <Camera size={22} color={isScanning ? "var(--accent-color)" : "#8b949e"} />
        </label>
        
        <button 
          className={`ocr-btn ${isListening ? 'listening' : ''}`} 
          onClick={toggleVoice} 
          disabled={isScanning || isTyping}
          title="Voice Typing"
        >
          <Mic size={22} color={isListening ? "var(--danger-color)" : "#8b949e"} />
        </button>

        <input
          type="text"
          className="chat-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSend()}
          placeholder="Describe your symptoms (e.g. headache and fever)..."
        />
        <button
          className="send-btn"
          onClick={handleSend}
          disabled={!input.trim() || isTyping}
        >
          <Send color={!input.trim() || isTyping ? "#888" : "#fff"} size={20} />
        </button>
      </div>

      {/* App Footer */}
      <footer className="app-footer">
        <p>Built with ❤️ for a Healthier World | &copy; {new Date().getFullYear()} HealthBot AI</p>
      </footer>
    </div>
  );
}

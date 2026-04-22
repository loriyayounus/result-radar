import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { Radar, Search, BookOpen, Clock, FileText, ChevronDown, Download, AlertTriangle } from 'lucide-react';

const StudentDashboardPage: React.FC = () => {
    const navigate = useNavigate();
    const [isLoading, setIsLoading] = useState(false);
    const [studentInfo, setStudentInfo] = useState<any>(null);
    const [searchQuery, setSearchQuery] = useState({ branch: '', batch: '' });
    const [resultData, setResultData] = useState<any>(null);
    const [error, setError] = useState('');

    useEffect(() => {
        // Authenticate student session
        const storedUser = localStorage.getItem('studentUser');
        if (!storedUser) {
            navigate('/student'); // Redirect to login if no session
            return;
        }
        setStudentInfo(JSON.parse(storedUser));
    }, [navigate]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setSearchQuery({ ...searchQuery, [e.target.name]: e.target.value });
    };

    const handleSearch = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setResultData(null);
        
        if (!searchQuery.branch || !searchQuery.batch) {
            setError('Both Branch (e.g., IT) and Batch (e.g., 2023) are required.');
            return;
        }

        setIsLoading(true);
        try {
            // Call the /student endpoint with normalized Registration_No from session
            const res = await axios.get('http://localhost:5000/student', {
                params: {
                    regno: studentInfo.Registration_No,
                    branch: searchQuery.branch,
                    batch: searchQuery.batch
                }
            });
            setResultData(res.data);
            console.log(res.data);
        } catch (err: any) {
            console.error(err);
            if (err.response && err.response.data && err.response.data.message) {
                setError(err.response.data.message);
            } else {
                setError('Result not found or fetch failed. Check branch and batch.');
            }
        } finally {
            setIsLoading(false);
        }
    };

    const handleLogout = () => {
        localStorage.removeItem('studentUser');
        navigate('/student');
    };

    if (!studentInfo) return null; // Wait for session check

    return (
        <div className="min-h-screen bg-gray-950 text-white flex flex-col font-sans">
            {/* Header */}
            <header className="p-5 flex items-center justify-between border-b border-gray-800 bg-gray-900 sticky top-0 z-50">
                <div className="flex items-center gap-3">
                    <Radar className="w-8 h-8 text-blue-500" />
                    <h1 className="text-2xl font-bold tracking-tight">Result Radar</h1>
                    <span className="text-xs bg-blue-950 text-blue-300 px-3 py-1 rounded-full font-medium ml-2">Student Portal</span>
                </div>
                <div className="flex items-center gap-4">
                    <div className="text-right">
                        <p className="text-sm font-semibold">{studentInfo.Name || 'Student Name'}</p>
                        <p className="text-xs text-gray-500">{studentInfo.Registration_No}</p>
                    </div>
                    <button onClick={handleLogout} className="text-sm px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg hover:bg-gray-700 transition-colors">
                        Logout
                    </button>
                </div>
            </header>

            <main className="flex-grow p-6 lg:p-10">
                <div className="mb-12">
                    <h2 className="text-3xl font-bold tracking-tight mb-3">Welcome, {studentInfo.Name.split(' ')[0]}!</h2>
                    <p className="text-gray-400">Search for your results by entering your enrolled Branch and Batch year.</p>
                </div>

                {/* Exactly alike Search Bar */}
                <form onSubmit={handleSearch} className="mb-10 p-8 bg-gray-900 border border-gray-800 rounded-3xl flex flex-wrap items-end gap-6 shadow-xl">
                    <div className="flex-1 min-w-[250px]">
                        <label className="text-sm font-medium text-gray-500 mb-2 block">Your Branch (e.g., IT, CSE, MECH)</label>
                        <input
                            type="text"
                            name="branch"
                            placeholder="Enter branch code"
                            value={searchQuery.branch}
                            onChange={handleChange}
                            className="w-full px-5 py-4 bg-gray-800 border border-gray-700 rounded-xl focus:ring-2 focus:ring-blue-500"
                        />
                    </div>
                    <div className="flex-1 min-w-[250px]">
                        <label className="text-sm font-medium text-gray-500 mb-2 block">Your Batch (e.g., 2023)</label>
                        <input
                            type="text"
                            name="batch"
                            placeholder="Enter batch year"
                            value={searchQuery.batch}
                            onChange={handleChange}
                            className="w-full px-5 py-4 bg-gray-800 border border-gray-700 rounded-xl focus:ring-2 focus:ring-blue-500"
                        />
                    </div>
                    <button
                        type="submit"
                        disabled={isLoading}
                        className="h-[60px] px-8 bg-blue-600 text-white font-semibold rounded-xl hover:bg-blue-700 transition-all flex items-center justify-center gap-3 disabled:opacity-60 min-w-[180px]"
                    >
                        <Search className="w-5 h-5" />
                        {isLoading ? 'Searching...' : 'Search Results'}
                    </button>
                </form>

                {error && (
                    <div className="mb-10 bg-red-950 border border-red-700 text-red-300 p-6 rounded-2xl text-sm font-medium flex items-start gap-4 shadow-lg">
                        <AlertTriangle className="w-6 h-6 text-red-500 mt-0.5" />
                        <div>
                            <p className="font-bold text-base mb-1">Search Failed</p>
                            <p className="text-red-400">{error}</p>
                        </div>
                    </div>
                )}

                {/* Exactly alike Results Section */}
                {resultData && (
                    <div className="space-y-8">
                        {resultData.pdf && (
                            <div className="bg-gray-900 border border-gray-800 rounded-2xl p-6 flex items-center justify-between gap-6 shadow-xl">
                                <div className="flex items-center gap-4">
                                    <FileText className="w-12 h-12 text-red-500 bg-red-950 p-3 rounded-xl" />
                                    <div>
                                        <h4 className="text-lg font-bold">Consolidated Result Sheet</h4>
                                        <p className="text-sm text-gray-500">Official PDF for {searchQuery.branch} - Batch {searchQuery.batch}</p>
                                    </div>
                                </div>
                                <a 
                                    href={`http://localhost:5000${resultData.pdf}`} 
                                    target="_blank" 
                                    rel="noopener noreferrer" 
                                    className="px-5 py-3 bg-red-600 text-white rounded-xl font-semibold flex items-center gap-2.5 hover:bg-red-700 transition-colors"
                                >
                                    <Download className="w-4 h-4" />
                                    Download PDF
                                </a>
                            </div>
                        )}

                        {resultData.student.map((semData: any, index: number) => (
                            <div key={index} className="bg-gray-900 border border-gray-800 rounded-2xl overflow-hidden shadow-xl">
                                <div className="p-6 border-b border-gray-800 flex items-center justify-between">
                                    <div className="flex items-center gap-3">
                                        <BookOpen className="w-6 h-6 text-gray-600" />
                                        <h3 className="text-xl font-bold text-gray-300">
                                            Semester {index + 1} Performance
                                        </h3>
                                        <span className="text-xs font-mono px-2 py-0.5 bg-gray-800 border border-gray-700 rounded text-gray-500 uppercase">
                                            {semData.semester}
                                        </span>
                                    </div>
                                    <div className={`px-4 py-1.5 rounded-full font-medium text-xs flex items-center gap-2 ${semData.Result && semData.Result.toLowerCase().includes('pass') ? 'bg-green-950 text-green-300 border border-green-700' : 'bg-red-950 text-red-300 border border-red-700'}`}>
                                        <Clock className="w-3.5 h-3.5" />
                                        Status: {semData.Result || 'Unknown'}
                                    </div>
                                </div>
                                
                                {/* Table view, matching Admin search results for this semester */}
                                <div className="overflow-x-auto">
                                    <table className="w-full text-sm text-gray-400">
                                        <thead className="bg-gray-800 text-xs text-gray-500 uppercase tracking-wider">
                                            <tr>
                                                <th className="px-6 py-4 text-left font-medium">Metric</th>
                                                <th className="px-6 py-4 text-left font-medium">Value / Score</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-800">
                                            {Object.entries(semData).filter(([key, value]) => 
    !['Registration_No', 'Registration No', 'Name', 'Student_Name', 'Result', 'semester'].includes(key)
    && value !== undefined
).map(([key, value]) => (
                                                <tr key={key} className="hover:bg-gray-800">
                                                    <td className="px-6 py-4 text-left font-medium text-gray-300 capitalize">
                                                        {key.replace(/_/g, ' ')}
                                                    </td>
                                                    <td className="px-6 py-4 text-left font-mono text-white">
                                                        {value !== undefined && value !== null && value !== '' ? String(value) : '-'}
                                                    </td>
                                                </tr>
                                            ))}
                                             <tr className="bg-gray-950/50">
                                                <td className="px-6 py-4 text-left font-medium text-gray-300">Detailed Result</td>
                                                <td className="px-6 py-4 text-left font-bold text-white">
                                                    {semData.Result || '-'}
                                                </td>
                                            </tr>
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                {resultData && resultData.student.length === 0 && (
                     <div className="mb-10 p-10 bg-gray-900 border border-gray-800 rounded-3xl text-center space-y-6 shadow-xl">
                        <AlertTriangle className="w-16 h-16 text-yellow-500 mx-auto" />
                        <h4 className="text-2xl font-bold">No Semester Records Found</h4>
                        <p className="text-gray-400 max-w-lg mx-auto">Results for branch {searchQuery.branch} and batch {searchQuery.batch} have not yet been uploaded for your registration number.</p>
                    </div>
                )}
            </main>
        </div>
    );
};

export default StudentDashboardPage;
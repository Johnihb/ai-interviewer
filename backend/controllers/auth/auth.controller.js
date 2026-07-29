import User from "../../models/user.model.js";
import serverResponse from "../../lib/action/api_Response.js";
import setCookies from "../../lib/cookie.js";
import InterviewSession from "../../models/interviewSession.model.js";

export const signupController = async (req, res) => {
  try {
    const {  email, password, confirmPassword } = req.body;
    const name = req.body?.name.trim();
    if (!name || !email || !password || !confirmPassword) {
      return res.status(400).json(serverResponse(400, 302));
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json(serverResponse(400, 300));
    }

    let user = await User.create({ name, email, password });
    await user.save();

    setCookies(res, user._id);

    user = {
      name: user.name,
      email: user.email,
      _id: user._id,
    };

    res.status(201).json(serverResponse(201, 200, { user, session: null }));
  } catch (error) {
    res.status(500).json(serverResponse(500, 301));
  }
};

export const loginController = async (req, res) => {
  try {
    const { email, password } = req.body;

    let user = await User.findOne({ email });

    if (!user) {
      return res.status(400).json(serverResponse(400, 301));
    }

    const isMatched = await user.comparePassword(password);
    if (!isMatched) {
      return res.status(400).json(serverResponse(400, 302));
    }

    setCookies(res, user._id);
    user = {
      name: user.name,
      email: user.email,
      _id: user._id,
    };
    const session = await InterviewSession.findOne({
      userId: user._id,
      status: "pending",
    })
      .select("role questions qaStatus qaResult cvStatus cvResult createdAt")
      .lean();

    res.status(200).json(serverResponse(200, 201, { user, session }));
  } catch (error) {
    res.status(500).json(serverResponse(500, 3));
  }
};

export const getUser = async (req, res) => {
  try {
    const { user } = req;
    const session = await InterviewSession.findOne({
      userId: user._id,
      status: "pending",
    })
      .select("role questions qaStatus qaResult cvStatus cvResult createdAt")
      .lean();

    return res.status(200).json(serverResponse(200, 203, {
      user: { name: user.name, email: user.email, _id: user._id },
      session,
    }));
  } catch (error) {
    console.error('getUser error:', error);
    return res.status(500).json(serverResponse(500, 1));  }
};

export const logoutController = async (req, res) => {
  try {
    await res.clearCookie("token", {
      sameSite: "Strict",
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
    });
    res.status(200).json(serverResponse(200, 201));
  } catch (error) {
    res.status(500).json(serverResponse(500, 2));
  }
};

export const checkUsername = async (req, res) => {
  console.log("hlo");
  try {

    const name  = req.body?.name.trim();
    if (!name || name.length < 3 ) {
      return res.status(400).json(serverResponse(400, 302));
    }else if(name.length > 20){
      return res.status(400).json(serverResponse(400, 500));
    }


    
    const user = await User.findOne({ name }).select("name").lean();
    if (user) {
      return res.status(200).json(serverResponse(200, 300 , {exist:true} ));
    }
    return res.status(200).json(serverResponse(404, 304 , {exist:false}));
  } catch (error) {
    res.status(500).json(serverResponse(500, 304));
  }
};

const express = require('express');
const router = express.Router();
const Blog = require('../models/Blog');
const verifyToken = require('../middleware/authMiddleware');
const upload = require('../middleware/uploadMiddleware');
const cloudinary = require('../config/cloudinary');

// Helper function: Memory buffer ko Cloudinary par stream upload karta hai
const uploadToCloudinary = (fileBuffer) => {
  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      { folder: 'mern_blog_images' },
      (error, result) => {
        if (error) return reject(error);
        resolve(result);
      }
    );

    uploadStream.end(fileBuffer);
  });
};


// =====================================================
// GET /api/blogs - Fetch All
// =====================================================
router.get('/', async (req, res) => {
  try {
    const blogs = await Blog.find().sort({ createdAt: -1 });

    return res.status(200).json(blogs);
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to fetch blogs.'
    });
  }
});


// =====================================================
// GET /api/blogs/:id - Fetch Single
// =====================================================
router.get('/:id', async (req, res) => {
  try {
    const blog = await Blog.findById(req.params.id);

    if (!blog) {
      return res.status(404).json({
        message: 'Blog post not found.'
      });
    }

    return res.status(200).json(blog);
  } catch (error) {
    return res.status(500).json({
      message: 'Invalid Blog ID or Server Error.'
    });
  }
});


// =====================================================
// POST /api/blogs - Create Blog
// =====================================================
router.post(
  '/',
  verifyToken,
  upload.single('image'),
  async (req, res) => {
    try {
      // CATEGORY ADDED HERE
      const {
        title,
        description,
        author,
        category
      } = req.body;

      if (!title || !description) {
        return res.status(400).json({
          message: 'Title and description are required.'
        });
      }

      if (!req.file) {
        return res.status(400).json({
          message: 'Please select an image file to upload.'
        });
      }

      // Cloudinary Upload
      const result = await uploadToCloudinary(req.file.buffer);

      const newBlog = await Blog.create({
        title,
        description,

        // CATEGORY SAVED HERE
        category: category || 'General',

        image: result.secure_url,

        author: author || req.user.name,

        user: req.user.id,
      });

      return res.status(201).json({
        message: 'Blog created successfully!',
        blog: newBlog
      });

    } catch (error) {
      return res.status(500).json({
        message: error.message || 'Server Error'
      });
    }
  }
);


// =====================================================
// PUT /api/blogs/:id - Update Blog
// =====================================================
router.put(
  '/:id',
  verifyToken,
  upload.single('image'),
  async (req, res) => {
    try {
      const blog = await Blog.findById(req.params.id);

      if (!blog) {
        return res.status(404).json({
          message: 'Blog post not found.'
        });
      }

      if (blog.user.toString() !== req.user.id) {
        return res.status(403).json({
          message: 'Unauthorized action.'
        });
      }

      let imageUrl = blog.image;

      // Agar new image file select ki gayi ho
      if (req.file) {
        const result = await uploadToCloudinary(req.file.buffer);

        imageUrl = result.secure_url;
      }

      const updatedData = {
        title: req.body.title || blog.title,

        description:
          req.body.description || blog.description,

        // CATEGORY UPDATE ADDED HERE
        category:
          req.body.category || blog.category || 'General',

        image: imageUrl,
      };

      const updatedBlog = await Blog.findByIdAndUpdate(
        req.params.id,
        { $set: updatedData },
        {
          new: true,
          runValidators: true
        }
      );

      return res.status(200).json({
        message: 'Blog updated successfully!',
        blog: updatedBlog
      });

    } catch (error) {
      return res.status(500).json({
        message: error.message || 'Server Error'
      });
    }
  }
);


// =====================================================
// DELETE /api/blogs/:id - Delete
// =====================================================
router.delete('/:id', verifyToken, async (req, res) => {
  try {
    const blog = await Blog.findById(req.params.id);

    if (!blog) {
      return res.status(404).json({
        message: 'Blog post not found.'
      });
    }

    if (blog.user.toString() !== req.user.id) {
      return res.status(403).json({
        message: 'Unauthorized action.'
      });
    }

    await Blog.findByIdAndDelete(req.params.id);

    return res.status(200).json({
      message: 'Blog post deleted successfully.'
    });

  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Server Error'
    });
  }
});


// =====================================================
// PUT /api/blogs/:id/like - Like / Unlike Blog Post
// =====================================================
router.put('/:id/like', verifyToken, async (req, res) => {
  try {
    const blog = await Blog.findById(req.params.id);

    if (!blog) {
      return res.status(404).json({
        message: 'Blog post not found.'
      });
    }

    // Check if user already liked this post
    const isLiked = blog.likes.includes(req.user.id);

    if (isLiked) {
      // Unlike: remove user ID
      blog.likes = blog.likes.filter(
        (userId) => userId.toString() !== req.user.id
      );
    } else {
      // Like: add user ID
      blog.likes.push(req.user.id);
    }

    await blog.save();

    return res.status(200).json({
      message: isLiked ? 'Unliked' : 'Liked',
      likes: blog.likes
    });

  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Server Error'
    });
  }
});


// =====================================================
// GET /api/blogs/user/my-blogs
// =====================================================
router.get('/user/my-blogs', verifyToken, async (req, res) => {
  try {
    const myBlogs = await Blog.find({
      user: req.user.id
    }).sort({
      createdAt: -1
    });

    return res.status(200).json(myBlogs);

  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Server Error'
    });
  }
});


// POST /api/blogs/:id/comment - Add Comment
router.post('/:id/comment', verifyToken, async (req, res) => {
  try {
    const { text } = req.body;
    if (!text || text.trim() === '') {
      return res.status(400).json({ message: 'Comment text cannot be empty.' });
    }

    const blog = await Blog.findById(req.params.id);
    if (!blog) {
      return res.status(404).json({ message: 'Blog post not found.' });
    }

    const newComment = {
      user: req.user.id,
      userName: req.user.name,
      text: text.trim(),
    };

    blog.comments.push(newComment);
    await blog.save();

    return res.status(201).json({ message: 'Comment added successfully', comments: blog.comments });
  } catch (error) {
    return res.status(500).json({ message: error.message || 'Server Error' });
  }
});


module.exports = router;
import Joi from "joi";
import jwt from "jsonwebtoken";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcrypt";
import message from "../utils/messages.js";
import { randomStringAsBase64Url } from "../utils/helper.js";
import nodemailer from 'nodemailer';
import { fileURLToPath } from 'url';
import path from 'path'
import hbs from "nodemailer-express-handlebars";
import localStorage from 'localStorage'
import { createNormalNotificationForUser, sendNotificationRelateToAppToUser } from "../utils/notification.js";
import { sendNotificationEmail, createNormalNotificationForAdmin, sendNotification } from "../utils/helpers/notification.service.js";
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const prisma = new PrismaClient();
const baseurl = process.env.BASE_URL;

const EMAIL_USER = process.env.EMAIL_USER;
const EMAIL_PASS = process.env.EMAIL_PASS;


const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: 465,
  secure: true,
  auth: {
    user: EMAIL_USER,
    pass: EMAIL_PASS
  },
  tls: {
    rejectUnauthorized: false
  }

});
// var transporter = nodemailer.createTransport({
//   // service: 'gmail',
//   host: "smtp.gmail.com",
//   port: 587,
//   // secure: true,
//   auth: {
//     user: "yashraj.ctinfotech@gmail.com",
//     pass: "lggh qqgx fkuc efwq",
//   },
// });

const handlebarOptions = {
  viewEngine: {
    partialsDir: path.resolve(__dirname, "../view/"),
    defaultLayout: false,
  },
  viewPath: path.resolve(__dirname, "../view/"),
};
transporter.use("compile", hbs(handlebarOptions));
export async function login(req, res) {
  try {
    const secretKey = process.env.SECRET_KEY;
    const { email, password, fcm_token } = req.body;
    const schema = Joi.alternatives(
      Joi.object({
        //email: Joi.string().min(5).max(255).email({ tlds: { allow: false } }).lowercase().required(),
        email: Joi.string()
          .min(5)
          .max(255)
          .email({ tlds: { allow: false } })
          .lowercase()
          .required(),
        password: Joi.string().min(8).max(15).required().messages({
          "any.required": "{{#label}} is required!!",
          "string.empty": "can't be empty!!",
          "string.min": "minimum 8 value required",
          "string.max": "maximum 15 values allowed",
        }),
        fcm_token: Joi.string().optional(),
      })
    );
    const result = schema.validate({ email, password, fcm_token });

    if (result.error) {
      const message = result.error.details.map((i) => i.message).join(",");
      return res.json({
        message: result.error.details[0].message,
        error: message,
        missingParams: result.error.details[0].message,
        status: 400,
        success: false,
      });
    } else {
      const user = await prisma.admin.findUnique({
        where: {
          email: email,
        },
      });
      if (!user || !(await bcrypt.compare(password, user.password))) {
        return res.status(400).json({
          success: false,
          message: "Invalid credentials",
          status: 400,
        });
      }
      // if (user.isVerified === false) {
      //     return res.status(400).json({
      //         message: "Please verify your account",
      //         status: 400,
      //         success: false
      //     })
      // }
      if (fcm_token) {
        await prisma.admin.update({
          where: {
            email: email,
          },
          data: {
            fcm_token: fcm_token,
          },
        });
      }

      // const userData = await prisma.admin.findUnique({
      //   where: {
      //     email: email,
      //   },
      //    where: { role: 'SUBADMIN' },
      // orderBy: { id: 'desc' },
      // include: { Permission: { include: { feature: true } } }
      // });

      const userData = await prisma.admin.findUnique({
        where: { email }
      });

      let result = userData;

      if (userData?.role === 'SUBADMIN') {
        result = await prisma.admin.findUnique({
          where: { email },
          include: {
            Permission: {
              include: { feature: true }
            }
          }
        });
      }

      const token = jwt.sign(
        { adminId: user.id, role: user.role, email: user.email },
        secretKey,
        { expiresIn: "3d" }
      );
      return res.json({
        status: 200,
        success: true,
        message: "Login successful!",
        token: token,
        admin: result,
      });
    }
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      message: "Internal Server Error",
      success: false,
      error: error,
    });
  }
}

export async function passwordChange(req, res) {
  try {
    const { currPassword, newPassword } = req.body;

    const schema = Joi.alternatives(
      Joi.object({
        //email: Joi.string().min(5).max(255).email({ tlds: { allow: false } }).lowercase().required(),
        currPassword: Joi.string().min(8).required().messages({
          "any.required": "{{#label}} is required!!",
          "string.empty": "can't be empty!!",
          "string.min": "minimum 8 value required",
          "string.max": "maximum 15 values allowed",
        }),

        newPassword: Joi.string().min(8).required().messages({
          "any.required": "{{#label}} is required!!",
          "string.empty": "can't be empty!!",
          "string.min": "minimum 8 value required",
          "string.max": "maximum 15 values allowed",
        }),
      })
    );
    const result = schema.validate({ currPassword, newPassword });

    if (result.error) {
      const message = result.error.details.map((i) => i.message).join(",");
      return res.json({
        message: result.error.details[0].message,
        error: message,
        missingParams: result.error.details[0].message,
        status: 400,
        success: false,
      });
    } else {
      const admin = await prisma.admin.findUnique({
        where: {
          id: req.user.id,
        },
      });

      if (!admin || !(await bcrypt.compare(currPassword, admin.password))) {
        return res.status(400).json({
          success: false,
          message: "Invalid credentials",
          status: 400,
        });
      }
      const hashedPassword = await bcrypt.hash(newPassword, 10);

      await prisma.admin.update({
        where: {
          id: req.user.id,
        },
        data: {
          password: hashedPassword,
        },
      });

      return res.json({
        status: 200,
        success: true,
        message: "Password changed successfully",
      });
    }
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      message: "Internal Server Error",
      success: false,
      error: error,
    });
  }
}

// export async function dashBoard(req, res) {
//   try {

//     const currentDate = new Date();

//     // Start of tomorrow in UTC
//     const startOfToday = new Date(Date.UTC(
//       currentDate.getUTCFullYear(),
//       currentDate.getUTCMonth(),
//       currentDate.getUTCDate(),
//       0, 0, 0, 0
//     ));

//     console.log('startdate', startOfToday)

//     const users = await prisma.user.findMany({
//       where: {
//         createdAt: {
//           gte: startOfToday
//         }
//       },
//       orderBy: {
//         createdAt: "desc",
//       },
//     });
//     const totalUsers = await prisma.user.count({
//       where:{

//       }
//     });
//     const formattedUsers = users.map((user) => ({
//       ...user,
//       avatar_url: user.avatar_url
//         ? `${baseurl}/images/${user.avatar_url}`
//         : null,
//     }));

//     const newSubscriptionCount = await prisma.userSubscription.count({
//       where: {
//         start_date: {
//           gte: startOfToday
//         },
//         sub_status: 1
//       }
//     });

//     const totalSales = await prisma.userSubscription.findMany({
//       where: {
//         expired_at: {
//           gte: startOfToday
//         },
//         sub_status: 1
//       },
//       include: {
//         plan: true
//       }
//     });
//     let salesAmount = 0
//     await Promise.all(totalSales.map((sales) => {
//       salesAmount += parseInt(sales.plan.amount)
//     }))
//     const newAssetPromoted = await prisma.asset.count({
//       where: {
//         promote: {
//           not: 0
//         },
//         updatedAt: {
//           gte: startOfToday
//         }
//       }
//     })
//     const totalAssetPromoted = await prisma.asset.count({
//       where: {
//         promote: {
//           not: 0
//         },
//       }
//     })
//     return res.json({
//       status: 200,
//       success: true,
//       message: "All users data",
//       newUsers: formattedUsers.length,
//       salesAmount,
//       newAssetPromoted, newSubscriptionCount, totalAssetPromoted,
//       data: formattedUsers,
//     });
//   } catch (error) {
//     console.log(error);
//     return res.json({
//       success: false,
//       message: "Internal Server Error",
//       status: 500,
//       error: error,
//     });
//   }
// }

export async function dashBoard(req, res) {
  try {

    const currentDate = new Date();

    // Start of tomorrow in UTC
    const startOfToday = new Date(Date.UTC(
      currentDate.getUTCFullYear(),
      currentDate.getUTCMonth(),
      currentDate.getUTCDate(),
      0, 0, 0, 0
    ));

    console.log('startdate', startOfToday)

    // const users = await prisma.user.findMany({
    //   where: {
    //     createdAt: {
    //       gte: startOfToday
    //     }
    //   },
    //   orderBy: {
    //     createdAt: "desc",
    //   },
    // });
    const totalUsers = await prisma.user.count({
      // where: {
      //   isVerified: true
      // }

    });
    // const formattedUsers = users.map((user) => ({
    //   ...user,
    //   avatar_url: user.avatar_url
    //     ? `${baseurl}/images/${user.avatar_url}`
    //     : null,
    // }));

    const newSubscriptionCount = await prisma.userSubscription.count({
      where: {
        start_date: {
          gte: startOfToday
        },
        sub_status: 1
      }
    });
    const totalSubscriptionCount = await prisma.userSubscription.count({
    });

    const totalSales = await prisma.userSubscription.findMany({
      where: {
        // expired_at: {
        //   gte: startOfToday
        // },
        // sub_status: 1
      },
      include: {
        plan: true
      }
    });
    let salesAmount = 0
    await Promise.all(totalSales.map((sales) => {
      salesAmount += parseInt(sales.plan.amount)
    }))
    const newAssetPromoted = await prisma.asset.count({
      where: {
        promote: {
          not: 0
        },
        updatedAt: {
          gte: startOfToday
        }
      }
    })
    const totalAssetPromoted = await prisma.asset.count({
      where: {
        promote: {
          not: 0
        },
      }
    })

    const reportAssets = await prisma.reportAsset.groupBy({
      by: ['assetId'],
      _count: {
        assetId: true,
      },
    });

    // Count distinct user IDs
    const reportUser = await prisma.reportUser.groupBy({
      by: ['reportedToUserId'],
      _count: {
        reportedToUserId: true,
      },
    });

    const reportedAssetCount = reportAssets.length;
    const reportedUserCount = reportUser.length;

    return res.json({
      status: 200,
      success: true,
      message: "All users data",
      // newUsers: formattedUsers.length,
      salesAmount,
      newAssetPromoted, newSubscriptionCount, totalAssetPromoted, totalUsers, totalSubscriptionCount, reportedAssetCount, reportedUserCount
      // data: formattedUsers,
    });
  } catch (error) {
    console.log(error);
    return res.json({
      success: false,
      message: message.err,
      status: 500,
      error: error,
    });
  }
}

export async function getAllUsers(req, res) {
  try {

    const currentDate = new Date();

    // Start of tomorrow in UTC
    const startOfToday = new Date(Date.UTC(
      currentDate.getUTCFullYear(),
      currentDate.getUTCMonth(),
      currentDate.getUTCDate(),
      0, 0, 0, 0
    ));
    const { search, page = 1, limit = 10 } = req.query;
    const users = await prisma.user.findMany({
      where: {
        full_name: {
          contains: search
        }
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    await Promise.all(users.map(async (user) => {
      if (user.avatar_url) {
        user.avatar_url = `${baseurl}/images/${user.avatar_url}`
      }
      const userSubscription = await prisma.userSubscription.findFirst({
        where: {
          userId: user.id,
          expired_at: {
            gte: startOfToday
          },
          sub_status: 1
        }
      })
      if (userSubscription) {
        user.hasPremium = true
      }
      else {
        user.hasPremium = false
      }
    }));

    const totalUsers = await prisma.user.count({})



    return res.json({
      status: 200,
      success: true,
      message: "All users data",
      count: totalUsers,
      data: users,
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      message: "Internal Server Error",
      success: false,
      error: error,
    });
  }
}

export async function getAllAssets(req, res) {
  try {
    const { search, status, date, promote, page = 1, limit = 10 } = req.query;
    const filterQuery = {
      ...(status && { status }),  // Filter by status if present
      ...(promote !== null && promote !== undefined && {
        promote: parseInt(promote) === 0 ? 0 : { not: 0 }
      }),  // Filter by promote if present and parsed correctly
      ...(date && {
        createdAt: {
          gte: new Date(new Date(date).setUTCHours(0, 0, 0, 0)),  // Start of the given date
          lte: new Date(new Date(date).setUTCHours(23, 59, 59, 999))  // End of the given date
        }
      }),
      ...(search && {
        OR: [
          { AssetName: { contains: search, } },  // Case insensitive search in AssetName
          { AssetIdentifier: { contains: search, } },
          { UIC: { contains: search, } }  // Case insensitive search in UIC
        ]
      }),
    };

    const assets = await prisma.asset.findMany({
      where: filterQuery,
      include: {
        AssetImages: true,
        user: true
      },
      orderBy: {
        promote: 'desc'
      },
      //skip: parseInt((page - 1) * limit), take: parseInt(limit)
    })

    await Promise.all(assets.map(async (asset) => {
      if (asset.AssetImages) {
        for (let i = 0; i < asset.AssetImages.length; i++) {
          asset.AssetImages[i].image_url = `${baseurl}/images/${asset.AssetImages[i].image_url}`
        }
      }
      if (asset.user.avatar_url) {
        asset.user.avatar_url = `${baseurl}/images/${asset.user.avatar_url}`
      }
      return asset
    }))

    const count = await prisma.asset.count({
      where: filterQuery
    })

    return res.status(200).json({
      status: 200,
      message: 'Assets',
      success: true,
      assets,
      count

    })
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error: error
    })

  }
}

export async function getAllCategory(req, res) {
  try {
    const { search } = req.query
    const categoryList = await prisma.category.findMany({
      where: {
        categoryName: {
          contains: search
        }
      },
      orderBy: {
        id: 'desc'
      }
    });
    console.log(categoryList);
    const formattedCategories = categoryList.map((category) => ({
      ...category,
      categoryImage: category.categoryImage
        ? `${baseurl}/images/${category.categoryImage}`
        : null,
    }));

    return res.json({
      status: 200,
      success: true,
      message: "All Categories data",
      data: formattedCategories,
      count: formattedCategories.length,
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      message: "Internal Server Error",
      success: false,
      error: error,
    });
  }
}

export async function getAllSubCategory(req, res) {
  try {
    const { search } = req.query
    const categoryList = await prisma.subCategory.findMany({
      where: {
        subCategory: search
      },
      include: {
        category: true
      },
      orderBy: {
        id: 'desc'
      }
    });

    await Promise.all(categoryList.map((category) => {
      if (category.category.categoryImage) {
        category.category.categoryImage = `${baseurl}/images/${category.category.categoryImage}`
      }
    }))

    return res.json({
      status: 200,
      success: true,
      message: "All Sub-Categories ",
      data: categoryList,
      count: categoryList.length,
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      message: "Internal Server Error",
      success: false,
      error: error,
    });
  }
}

export async function addCategory(req, res) {
  try {
    const { categoryName } = req.body;
    const schema = Joi.alternatives(
      Joi.object({
        categoryName: Joi.string().required(),
      })
    );
    const result = schema.validate(req.body);
    if (result.error) {
      const message = result.error.details.map((i) => i.message).join(",");
      return res.json({
        message: result.error.details[0].message,
        error: message,
        missingParams: result.error.details[0].message,
        status: 400,
        success: false,
      });
    }

    const category = await prisma.category.findFirst({
      where: {
        categoryName: categoryName
      }
    })
    if (category) {
      return res.json({
        status: 400,
        success: true,
        message: "Category with this name already exists",
      });
    }

    const addCategory = await prisma.category.create({
      data: {
        categoryName: categoryName,
        categoryImage: req.file && req.file.filename ? req.file.filename : null,
      },
    });
    return res.json({
      status: 200,
      success: true,
      message: "Category added successfully",
      data: addCategory,
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      message: "Internal Server Error",
      success: false,
      error: error,
    });
  }
}

export async function addSubCategory(req, res) {
  try {
    const { subCategory, categoryId } = req.body;
    const schema = Joi.alternatives(
      Joi.object({
        subCategory: Joi.string().required(),
        categoryId: Joi.number().required(),
      })
    );
    const result = schema.validate(req.body);
    if (result.error) {
      const message = result.error.details.map((i) => i.message).join(",");
      return res.json({
        message: result.error.details[0].message,
        error: message,
        missingParams: result.error.details[0].message,
        status: 400,
        success: false,
      });
    }
    const subCategoryData = await prisma.subCategory.findFirst({
      where: {
        subCategory: subCategory,
        categoryId: parseInt(categoryId),
      }
    })
    if (subCategoryData) {
      return res.json({
        status: 400,
        success: true,
        message: "Sub Category with this name already exists",
      });
    }
    await prisma.subCategory.create({
      data: {
        subCategory: subCategory,
        categoryId: parseInt(categoryId),
      },
    });

    return res.status(200).json({
      status: 200,
      message: "Sub-Category added successfully",
      success: true,
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      message: "Internal Server Error",
      success: false,
      error: error,
    });
  }
}

export async function updateCategory(req, res) {
  try {
    const { id, categoryName } = req.body;
    const schema = Joi.alternatives(
      Joi.object({
        categoryName: Joi.string().optional(),
        id: Joi.string().required()
      })
    );
    const result = schema.validate(req.body);
    if (result.error) {
      const message = result.error.details.map((i) => i.message).join(",");
      return res.json({
        message: result.error.details[0].message,
        error: message,
        missingParams: result.error.details[0].message,
        status: 400,
        success: false,
      });
    }

    if (categoryName) {
      const categoryData = await prisma.category.findFirst({
        where: {
          id: {
            not: parseInt(id)
          },
          categoryName: categoryName
        }
      });
      if (categoryData) {
        return res.json({
          status: 400,
          success: true,
          message: "Category with this name already exists",
        });
      }
      await prisma.category.update({
        where: {
          id: parseInt(id),
        },
        data: {
          categoryName: categoryName,
        },
      });
    }

    if (req.file && req.file.filename) {
      await prisma.category.update({
        where: {
          id: parseInt(id),
        },
        data: {
          categoryImage: req.file.filename,
        },
      });
    }

    return res.status(200).json({
      status: 200,
      message: "Category updated successfully",
      success: true,
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      message: "Internal Server Error",
      success: false,
      error: error,
    });
  }
}

export async function updateSubCategory(req, res) {
  try {
    const { id, subCategory, categoryId } = req.body;
    const schema = Joi.alternatives(
      Joi.object({
        id: Joi.number().required(),
        subCategory: Joi.string().optional(),
        categoryId: Joi.number().optional(),
      })
    );
    const result = schema.validate({ subCategory, categoryId, id });
    if (result.error) {
      const message = result.error.details.map((i) => i.message).join(",");
      return res.json({
        message: result.error.details[0].message,
        error: message,
        missingParams: result.error.details[0].message,
        status: 400,
        success: false,
      });
    }
    const subCategoryDetail = await prisma.subCategory.findUnique({
      where: {
        id: parseInt(id)
      }
    });
    if (subCategory) {


      const subCategoryData = await prisma.subCategory.findFirst({
        where: {
          id: {
            not: parseInt(id)
          },
          subCategory: subCategory,
          categoryId: subCategoryDetail.categoryId
        }
      })
      if (subCategoryData) {
        return res.json({
          status: 400,
          success: true,
          message: "Sub Category with this name already exists",
        });
      }
      await prisma.subCategory.update({
        where: {
          id: parseInt(id),
        },
        data: {
          subCategory: subCategory,
        },
      });
    }

    if (categoryId) {

      const existedCategory = await prisma.subCategory.findFirst({
        where: {
          subCategory: subCategoryDetail.subCategory,
          categoryId: parseInt(categoryId)
        }
      })
      if (existedCategory) {
        return res.json({
          status: 400,
          success: true,
          message: "Sub Category with this name already exists",
        });
      }

      await prisma.subCategory.update({
        where: {
          id: parseInt(id),
        },
        data: {
          categoryId: parseInt(categoryId),
        },
      });
    }

    return res.status(200).json({
      status: 200,
      message: "Sub-Category updated successfully",
      success: true,
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      message: "Internal Server Error",
      success: false,
      error: error,
    });
  }
}

export async function deleteCategory(req, res) {
  try {
    let { categoryId } = req.params;

    categoryId = parseInt(categoryId)

    await prisma.category.delete({
      where: {
        id: categoryId
      }
    })
    return res.status(200).json({
      status: 200,
      message: 'Category deleted successfully',
      success: true,
    })


  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error: error
    })

  }
}

export async function deleteSubCategory(req, res) {
  try {
    let { subcategoryId } = req.params;

    subcategoryId = parseInt(subcategoryId)

    await prisma.subCategory.delete({
      where: {
        id: subcategoryId
      }
    })
    return res.status(200).json({
      status: 200,
      message: 'Sub-Category deleted successfully',
      success: true,
    })


  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error: error
    })

  }
}

// export async function reportedAssets(req, res) {
//   try {
//     const reportedAssets = await prisma.reportAsset.findMany({
//       include: {
//         user: true,
//         asset: {
//           include: {
//             AssetImages: true
//           }
//         }
//       },
//       orderBy: {
//         id: 'desc'
//       }
//     });

//     await Promise.all(reportedAssets.map((reportAsset) => {

//       if (reportAsset.asset.AssetImages) {
//         for (let i = 0; i < reportAsset.asset.AssetImages.length; i++) {
//           reportAsset.asset.AssetImages[i].image_url = `${baseurl}/images/${reportAsset.asset.AssetImages[i].image_url}`
//         }
//       }
//       if (reportAsset.user.avatar_url) {
//         reportAsset.user.avatar_url = `${baseurl}/images/${reportAsset.user.avatar_url}`
//       }
//       return reportAsset

//     }))
//     return res.status(200).json({
//       status: 200,
//       message: 'Reported Assets ',
//       success: true,
//       reportedAssets,
//       count: reportedAssets.length
//     })

//   } catch (error) {
//     console.log(error);
//     return res.status(500).json({
//       status: 500,
//       message: 'Internal Server Error',
//       success: false,
//       error: error
//     })

//   }
// }

export async function reportedProfiles(req, res) {
  try {

    const reportProfiles = await prisma.reportUser.findMany({
      include: {
        reportedTo: true
      },
      orderBy: {
        createdAt: 'desc'
      }
    })
    await Promise.all(reportProfiles.map(async (reportProfile) => {
      if (reportProfile.reportedTo.avatar_url) {
        reportProfile.reportedTo.avatar_url = `${baseurl}/images/${reportProfile.reportedTo.avatar_url}`
      }
      const reportedBy = await prisma.user.findUnique({
        where: {
          id: reportProfile.reportedByUserId
        }
      })
      if (reportedBy.avatar_url) {
        reportedBy.avatar_url = `${baseurl}/images/${reportedBy.avatar_url}`
      }
      reportProfile.reportedByUser = reportedBy

      return reportProfile
    }))
    return res.status(200).json({
      status: 200,
      message: 'Reported Profiles ',
      success: true,
      reportProfiles,
      count: reportProfiles.length
    })
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error: error
    })
  }
}

export async function deleteAsset(req, res) {
  try {
    let { id } = req.params;

    id = parseInt(id);

    const asset = await prisma.asset.findUnique({
      where: {
        id: id,
      }
    })

    if (!asset) {
      return res.status(400).json({
        status: 200,
        message: 'Asset not found ',
        success: true,
      })
    }

    await prisma.asset.delete({
      where: {
        id: id,
      }
    })
    return res.status(200).json({
      status: 200,
      message: 'Asset deleted successfully',
      success: true,
    })

  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error: error
    })

  }
}

export async function deleteAccount(req, res) {
  try {
    let { id } = req.params;

    id = parseInt(id);


    const user = await prisma.user.findUnique({
      where: {
        id: id
      }
    })
    if (!user) {
      return res.status(400).json({
        status: 400,
        message: 'User Not Found',
        success: false,
      })
    }
    await prisma.chat.deleteMany({
      where: {
        participants: {
          some: {
            id: user.id
          }
        }
      }
    });

    await prisma.reportUser.deleteMany({
      where: {
        reportedByUserId: id
      }
    })

    await prisma.user.delete({
      where: {
        id: id
      }
    })

    const notification = await sendNotification({ toUserIds: user.id, title: 'Account Deactivated', content: `Your profile has been deactivated by our team.`, sendFCM: user.fcm_token });
    const mail = await sendNotificationEmail({
      to: user.email,
      subject: "Your profile has been deactivated",
      template: "mail_template",
      context: {
        title: "Your profile has been deactivated",
        message: `Hello ${user.full_name},

Your profile has been deactivated by our team. This means you will no longer appear in searches or interact with other users until it is re-enabled. 

If you believe this was in error or need further information, please contact support.

Thanks,  
Support Team.`
      },
    });


    return res.status(200).json({
      status: 200,
      message: 'Your profile has been deactivated by the admin team. You won’t appear in searches or be able to use key features.',
      success: true,
    })


  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error: error
    })

  }
}

export async function getPromotedAssets(req, res) {
  try {
    const { search, expired, page = 1, limit = 10 } = req.query;

    const currentDate = new Date();
    currentDate.setUTCHours(0, 0, 0, 0);
    const currentDateString = currentDate.toISOString().split('T')[0];
    const filterQuery = {
      ...(expired && {
        expireAt: {
          lt: currentDateString
        }
      }),
      ...(search && {
        OR: [
          { AssetName: { contains: search, } },  // Case insensitive search in AssetName
          { AssetIdentifier: { contains: search, } },
          { UIC: { contains: search, } }  // Case insensitive search in UIC
        ]
      }),
      ...{
        promote: {
          not: 0
        }
      }
    };

    const assets = await prisma.asset.findMany({
      where: filterQuery,
      include: {
        AssetImages: true,
        user: true
      },
      // orderBy: {
      //   promote: 'desc'
      // },
      orderBy: {
        createdAt: 'desc'
      },
      // skip: parseInt((page - 1) * limit), take: parseInt(limit)
    })

    await Promise.all(assets.map(async (asset) => {
      if (asset.AssetImages) {
        for (let i = 0; i < asset.AssetImages.length; i++) {
          asset.AssetImages[i].image_url = `${baseurl}/images/${asset.AssetImages[i].image_url}`
        }
      }
      if (asset.user.avatar_url) {
        asset.user.avatar_url = `${baseurl}/images/${asset.user.avatar_url}`
      }
      return asset
    }))

    return res.status(200).json({
      status: 200,
      message: 'Promoted Assets',
      success: true,
      assets,
      total: assets.length
    })

  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error: error
    })

  }
}

export async function getUserSubscription(req, res) {
  try {
    const { search, expired } = req.query;

    console.log(">>>>>>", new Date(new Date().setUTCHours(0, 0, 0, 0)))

    const filterQuery = {
      ...(expired && {
        expired_at: {
          lt: new Date(new Date().setUTCHours(0, 0, 0, 0))  // End of the given date
        }
      }),
      ...(search && {
        user: {
          full_name: {
            contains: search
          }
        }

      }),
    };
    const userSubscriptions = await prisma.userSubscription.findMany({
      where: filterQuery,
      include: {
        user: true,
        plan: true
      },
      orderBy: {
        created_at: 'desc'
      }
    });

    await Promise.all(userSubscriptions.map((sub) => {
      if (sub.user.avatar_url) {
        sub.user.avatar_url = `${baseurl}/images/${sub.user.avatar_url}`
      }
      return sub
    }))


    return res.status(200).json({
      status: 200,
      message: 'User Subscription',
      success: true,
      userSubscriptions,
      total: userSubscriptions.length
    })

  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error: error
    })

  }
}

export async function getSingleSubscription(req, res) {
  try {
    const { id } = req.params;

    const userSubscription = await prisma.userSubscription.findUnique({
      where: {
        id: parseInt(id)
      },
      include: {
        user: true,
        plan: true
      }
    });

    if (!userSubscription) {
      return res.status(400).json({
        status: 400,
        message: 'User Subscription Not Found',
        success: false,
      })

    }

    if (userSubscription.user.avatar_url) {
      userSubscription.user.avatar_url = `${baseurl}/images/${userSubscription.user.avatar_url}`
    }

    return res.status(200).json({
      status: 200,
      message: 'User Subscription',
      success: true,
      data: userSubscription
    })

  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error: error
    })

  }
}

export async function getUserById(req, res) {
  try {
    const { userId } = req.params;
    const currentDate = new Date();

    // Start of tomorrow in UTC
    const startOfToday = new Date(Date.UTC(
      currentDate.getUTCFullYear(),
      currentDate.getUTCMonth(),
      currentDate.getUTCDate(),
      0, 0, 0, 0
    ));
    const user = await prisma.user.findUnique({
      where: {
        id: parseInt(userId)
      }
    })
    if (!user) {
      return res.status(400).json({
        success: false,
        status: 400,
        message: 'User Not Found',
      })
    }
    if (user.avatar_url) {
      user.avatar_url = `${baseurl}/images/${user.avatar_url}`
    }
    const userSubscription = await prisma.userSubscription.findFirst({
      where: {
        userId: parseInt(userId),
        expired_at: {
          gte: startOfToday
        },
        sub_status: 1
      }
    })
    if (userSubscription) {
      user.hasPremium = true
    }
    else {
      user.hasPremium = false
    }

    return res.status(200).json({
      status: 200,
      message: 'User Data',
      success: true,
      data: user
    })

  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error: error
    })

  }
}

export async function getSingleAsset(req, res) {
  try {
    const { id } = req.params;
    const asset = await prisma.asset.findUnique({
      where: {
        id: parseInt(id),
      },
      include: {
        AssetImages: true,
        user: true
      }
    });
    if (!asset) {
      return res.status(400).json({
        status: 200,
        message: 'Asset Not Found ',
        success: true,
      })
    }
    for (let i = 0; i < asset.AssetImages.length; i++) {
      asset.AssetImages[i].image_url = `${baseurl}/images/${asset.AssetImages[i].image_url}`
    }

    if (asset.user.avatar_url) {
      asset.user.avatar_url = `${baseurl}/images/${asset.user.avatar_url}`
    }

    const [category, subCategory] = await Promise.all([
      prisma.category.findUnique({
        where: {
          id: asset.categoryId
        }
      }),
      prisma.subCategory.findUnique({
        where: {
          id: asset.subCategoryId
        }
      })
    ]);

    asset.category = category;
    asset.subCategory = subCategory;

    if (asset.category?.categoryImage) {
      asset.category.categoryImage = `${baseurl}/images/${asset.category.categoryImage}`
    }

    return res.status(200).json({
      status: 200,
      message: 'Asset Fetched Successfully',
      success: true,
      data: asset

    })
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error: error
    })

  }
}

export async function getSingleCategory(req, res) {
  try {
    const { id } = req.params
    const category = await prisma.category.findUnique({
      where: {
        id: parseInt(id)
      }
    })

    if (!category) {
      return res.status(400).json({
        status: 400,
        message: 'Category Not Found',
        success: false,
      })
    }
    if (category.categoryImage) {
      category.categoryImage = `${baseurl}/images/${category.categoryImage}`
    }
    return res.json({
      status: 200,
      success: true,
      message: "Category data",
      data: category
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error: error
    })
  }
}

export async function getSingleSubCategory(req, res) {
  try {
    const { id } = req.params
    const subCategory = await prisma.subCategory.findUnique({
      where: {
        id: parseInt(id)
      },
      include: {
        category: true
      }
    })

    if (!subCategory) {
      return res.status(400).json({
        status: 400,
        message: 'Sub-Category Not Found',
        success: false,
      })
    }
    if (subCategory.category.categoryImage) {
      subCategory.category.categoryImage = `${baseurl}/images/${subCategory.category.categoryImage}`
    }
    return res.json({
      status: 200,
      success: true,
      message: "Category data",
      data: subCategory
    });
  } catch (error) {
    console.log(error)
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error: error
    })
  }
}

export async function getMyProfile(req, res) {
  try {
    const admin = await prisma.admin.findUnique({
      where: {
        id: req.user.id
      }
    })

    let result = admin;

    if (admin?.role === 'SUBADMIN') {
      result = await prisma.admin.findUnique({
        where: { id: req.user.id },
        include: {
          Permission: {
            include: { feature: true }
          }
        }
      });
    }

    return res.json({
      status: 200,
      success: true,
      message: "Admin data",
      data: result
    });

  } catch (error) {
    console.log(error)
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error: error
    })
  }
}

export async function editProfile(req, res) {
  try {
    const { full_name } = req.body;
    const schema = Joi.alternatives(
      Joi.object({
        full_name: Joi.string().optional(),
      })
    )
    console.log("body", req.body)
    const result = schema.validate(req.body);
    if (result.error) {
      const message = result.error.details.map((i) => i.message).join(",");
      return res.json({
        message: result.error.details[0].message,
        error: message,
        missingParams: result.error.details[0].message,
        status: 400,
        success: false,
      });
    }
    const admin = await prisma.admin.findUnique({
      where: {
        id: req.user.id
      }
    })

    if (!admin) {
      return res.status(400).json({
        status: 400,
        message: 'Admin Not Found',
        success: false,
      })
    }

    await prisma.admin.update({
      where: {
        id: admin.id
      },
      data: {
        full_name: full_name ? full_name : admin.full_name
      }
    })
    return res.json({
      status: 200,
      success: true,
      message: "Profile Updated Successfully",
      data: admin
    });

  } catch (error) {
    console.log(error)
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error: error
    })
  }
}

export async function getAssetStatus(req, res) {
  try {
    const status = await prisma.assetStatus.findMany({
      orderBy: {
        id: 'desc'
      }
    });
    return res.status(200).json({
      status: 200,
      message: 'Asset Status',
      success: true,
      data: status
    })


  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error: error
    })

  }
}

export async function getAssetStatusById(req, res) {
  try {
    const { id } = req.params;

    const status = await prisma.assetStatus.findUnique({
      where: {
        id: parseInt(id)
      }
    })
    if (!status) {
      return res.status(400).json({
        status: 400,
        message: 'Status Not Found',
        success: false,
      })

    }
    return res.json({
      status: 200,
      success: true,
      message: "Status data",
      data: status
    });

  } catch (error) {
    console.log(error)
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error: error
    })

  }
}
export async function addAssetStatus(req, res) {
  try {
    const { name } = req.body;
    const schema = Joi.alternatives(
      Joi.object({
        name: Joi.string().required()
      })
    )
    console.log("body", req.body)
    const result = schema.validate(req.body);
    if (result.error) {
      const message = result.error.details.map((i) => i.message).join(",");
      return res.json({
        message: result.error.details[0].message,
        error: message,
        missingParams: result.error.details[0].message,
        status: 400,
        success: false,
      });
    }

    await prisma.assetStatus.create({
      data: {
        name: name
      }
    })
    return res.json({
      status: 200,
      success: true,
      message: "Asset Status Added Successfully ",
    });

  } catch (error) {
    console.log(error)
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error: error
    })

  }
}
export async function editAssetStatusById(req, res) {
  try {
    const { name, id } = req.body;
    const schema = Joi.alternatives(
      Joi.object({
        name: Joi.string().optional(),
        id: Joi.number().required(),
      })
    )
    console.log("body", req.body)
    const result = schema.validate(req.body);
    if (result.error) {
      const message = result.error.details.map((i) => i.message).join(",");
      return res.json({
        message: result.error.details[0].message,
        error: message,
        missingParams: result.error.details[0].message,
        status: 400,
        success: false,
      });
    }

    const status = await prisma.assetStatus.findUnique({
      where: {
        id: parseInt(id)
      }
    })
    if (!status) {
      return res.status(400).json({
        status: 400,
        message: 'Status Not Found',
        success: false,
      })

    }
    await prisma.assetStatus.update({
      where: {
        id: parseInt(id)
      },
      data: {
        name: name ? name : status.name
      }
    })
    return res.json({
      status: 200,
      success: true,
      message: "Asset Status Updated ",
    });

  } catch (error) {
    console.log(error)
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error: error
    })

  }
}
export async function deleteAssetStatusById(req, res) {
  try {
    const { id } = req.params;

    const status = await prisma.assetStatus.findUnique({
      where: {
        id: parseInt(id)
      }
    })
    if (!status) {
      return res.status(400).json({
        status: 400,
        message: 'Status Not Found',
        success: false,
      })

    }
    await prisma.assetStatus.delete({
      where: {
        id: parseInt(id)
      }
    })
    return res.json({
      status: 200,
      success: true,
      message: "Status Deleted",
    });

  } catch (error) {
    console.log(error)
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error: error
    })

  }
}

export async function forgotPassword(req, res) {
  try {
    const { email } = req.body;
    const schema = Joi.alternatives(
      Joi.object({
        email: Joi.string().min(5).max(255).email({ tlds: { allow: false } }).lowercase().required(),
      })
    );
    const result = schema.validate({ email });
    if (result.error) {
      const message = result.error.details.map((i) => i.message).join(",");
      return res.json({
        message: result.error.details[0].message,
        error: message,
        missingParams: result.error.details[0].message,
        status: 400,
        success: false,
      });
    } else {
      const admin = await prisma.admin.findUnique({
        where: {
          email: email,
        }
      })
      if (admin) {
        const genToken = randomStringAsBase64Url(20);
        await prisma.admin.update({
          where: {
            email: email
          },
          data: {
            token: genToken
          }
        })

        const adminToken = (await prisma.admin.findUnique({
          where: {
            email: email,
          },
          select: {
            token: true,
          }
        })).token;

        let mailOptions = {
          from: "yashrajmandloi0511@gmail.com",
          to: email,
          subject: "Forgot Password",
          template: "forget_template",
          context: {
            image_logo: `${baseurl}/mainLogo.png`,
            href_url: `${baseurl}/admin/verifyPassword/${adminToken}`,
            msg: `Please click below link to change password.`,
          },
        };
        transporter.sendMail(mailOptions, async function (error, info) {
          if (error) {
            return res.json({
              success: false,
              message: "Mail Not Delivered",
            });
          } else {
            return res.json({
              success: true,
              message:
                "Password reset link sent successfully. Please check your email ",
            });
          }
        });
      } else {
        return res.json({
          success: false,
          message: "Email address not found. Please enter a valid email",
          status: 400,
        });
      }
    }
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      message: "Internal Server Error",
      success: false,
      error: error,
    });
  }
};
export async function verifyPassword(req, res) {
  try {
    const id = req.params.token;

    console.log(id)

    if (!id) {
      return res.status(400).send("Invalid link");
    }
    else {
      const admin = await prisma.admin.findFirst({
        where: {
          token: id
        }
      })
      const token = admin.token;
      if (token) {
        console.log("here is the vertoken");
        localStorage.setItem('vertoken', JSON.stringify(token));
        res.render(path.join(__dirname, '../view/', 'forgetPassword.ejs'), { msg: "" });
      }
      else {
        res.render(path.join(__dirname, '../view/', 'forgetPassword.ejs'), { msg: "This admin is not Registered" });

      }
    }
  }
  catch (err) {
    console.log(err);
    res.send(`<div class="container">
        <p>404 Error, Page Not Found</p>
        </div> `);
  }
};
export async function changePassword(req, res) {
  try {
    const { password, confirm_password } = req.body;
    const token = JSON.parse(localStorage.getItem('vertoken'));
    console.log(">>>>>>>>>", token)
    const schema = Joi.alternatives(
      Joi.object({
        password: Joi.string().min(8).required().messages({
          "any.required": "{{#label}} is required!!",
          "string.empty": "can't be empty!!",
          "string.min": "minimum 8 value required",
          "string.max": "maximum 10 values allowed",
        }),
        confirm_password: Joi.string().min(8).required().messages({
          "any.required": "{{#label}} is required!!",
          "string.empty": "can't be empty!!",
          "string.min": "minimum 8 value required",
          "string.max": "maximum 10 values allowed",
        }),
      })
    )
    const result = schema.validate({ password, confirm_password });
    if (result.error) {
      const message = result.error.details.map((i) => i.message).join(",");
      res.render(path.join(__dirname, '../view/', 'forgetPassword.ejs'), {
        message: result.error.details[0].message,
        error: message,
        missingParams: result.error.details[0].message,
        msg: message
      });

    }
    else {
      if (password == confirm_password) {
        const admin = await prisma.admin.findFirst({
          where: {
            token: token
          }
        });
        if (admin) {
          const hashedPassword = await bcrypt.hash(password, 10);
          await prisma.admin.update({
            where: {
              id: admin.id
            },
            data: {
              password: hashedPassword
            }
          })
          // console.log("result2",result2)
          res.sendFile(path.join(__dirname, '../view/message.html'), { msg: "" });
          // else {
          //   res.render(path.join(__dirname ,'../view/', 'forgetPassword.ejs'), { msg: "Internal Error Occured, Please contact Support." });
          // }
        }
        else {
          return res.json({
            message: "admin not found please register your account",
            success: false,
            status: 400,
          })
        }
      }
      else {
        res.render(path.join(__dirname, '../view/', 'forgetPassword.ejs'),
          { msg: "Password and Confirm Password do not match" });
      }
    }
  }
  catch (error) {
    console.log(error);

    res.render(path.join(__dirname, '/view/', 'forgetPassword.ejs'),
      { msg: "Internal server error" })
    // return res.json({
    //     success: false,
    //     message: "Internal server error",
    //     status: 500
    // })
  }
};

export async function addFAQ(req, res) {
  try {
    const { question, answer } = req.body;
    const schema = Joi.alternatives(
      Joi.object({
        question: Joi.string().required(),
        answer: Joi.string().required()
      })
    )
    console.log("body", req.body)
    const result = schema.validate(req.body);
    if (result.error) {
      const message = result.error.details.map((i) => i.message).join(",");
      return res.json({
        message: result.error.details[0].message,
        error: message,
        missingParams: result.error.details[0].message,
        status: 400,
        success: false,
      });
    }
    await prisma.fAQ.create({
      data: {
        question: question,
        answer: answer
      }
    })
    return res.json({
      status: 200,
      success: true,
      message: "FAQ Added Successfully ",
    });

  } catch (error) {
    console.log(error)
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error: error
    })

  }
}


export async function getFAQById(req, res) {
  try {
    const { id } = req.params;

    const faq = await prisma.fAQ.findUnique({
      where: {
        id: parseInt(id)
      }
    })
    if (!faq) {
      return res.status(400).json({
        status: 400,
        message: 'FAQ Not Found',
        success: false,
      })

    }
    return res.json({
      status: 200,
      success: true,
      message: "FAQ data",
      data: faq
    });

  } catch (error) {
    console.log(error)
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error: error
    })

  }
}

export async function editFAQById(req, res) {
  try {
    const { question, answer, id } = req.body;
    const schema = Joi.alternatives(
      Joi.object({
        question: Joi.string().optional(),
        answer: Joi.string().optional(),
        id: Joi.number().required(),
      })
    )
    console.log("body", req.body)
    const result = schema.validate(req.body);
    if (result.error) {
      const message = result.error.details.map((i) => i.message).join(",");
      return res.json({
        message: result.error.details[0].message,
        error: message,
        missingParams: result.error.details[0].message,
        status: 400,
        success: false,
      });
    }

    const faq = await prisma.fAQ.findUnique({
      where: {
        id: parseInt(id)
      }
    })
    if (!faq) {
      return res.status(400).json({
        status: 400,
        message: 'FAQ Not Found',
        success: false,
      })

    }
    await prisma.fAQ.update({
      where: {
        id: parseInt(id)
      },
      data: {
        answer: answer ? answer : faq.answer,
        question: question ? question : faq.question
      }
    })
    const admin = await prisma.admin.findMany({ where: { id: req.user.id } });
    await Promise.all(admin.map(async (admin) => {
      const adminNotification = await createNormalNotificationForAdmin({ toAdminId: admin.id, byUserId: null, title: 'Faq Updated', content: `FAQ section updated by ${admin.full_name}` });
    }))
    return res.json({
      status: 200,
      success: true,
      message: "FAQ Updated Successfully ",
    });

  } catch (error) {
    console.log(error)
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error: error
    })

  }
}

export async function deleteFAQById(req, res) {
  try {
    const { id } = req.params;

    const faq = await prisma.fAQ.findUnique({
      where: {
        id: parseInt(id)
      }
    })
    if (!faq) {
      return res.status(400).json({
        faq: 400,
        message: 'FAQ Not Found',
        success: false,
      })

    }
    await prisma.fAQ.delete({
      where: {
        id: parseInt(id)
      }
    })
    return res.json({
      status: 200,
      success: true,
      message: "FAQ Deleted Successfully",
    });

  } catch (error) {
    console.log(error)
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error: error
    })

  }
}

export async function getFAQs(req, res) {
  try {
    const faq = await prisma.fAQ.findMany({
      orderBy: {
        createdAt: 'desc'
      }
    });
    return res.status(200).json({
      status: 200,
      message: 'FAQ Data',
      success: true,
      data: faq
    })


  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error: error
    })

  }
}

// export async function toggleUserStatusByAdmin(req, res) {
//   try {
//     const { id } = req.params;


//     const user = await prisma.user.findUnique({
//       where: { id: parseInt(id) },
//     });

//     if (!user) {
//       return res.status(404).json({
//         message: "User not found.",
//         success: false,
//         status: 404,
//       });
//     }

//     const newStatus = user.status === 1 ? 0 : 1;

//     const updatedUser = await prisma.user.update({
//       where: { id: parseInt(id) },
//       data: { status: newStatus },
//     });


//     let subject, message;
//     if (newStatus === 1) {
//       subject = "Your profile Has Been Reactivated";
//       message = `Hello ${user.full_name},

// Your profile has been reactivated. You can now continue to use the app as normal. 
// Thank you for your patience.
// Support Team`;
//     } else {
//       subject = "Your profile Has Been Deactivated";
//       message = `Hello ${user.full_name},

// Your profile has been Deactivated by our team. This means you will no longer appear in searches or interact with other users until it is re-enabled. If you believe this was in error or need further information, please contact support.  
// Support Team.`;
//     }

//     const notification = await sendNotification({ toUserIds: user.id, title: 'Account Deactivated', content: `Your profile has been deactivated by our team.`, sendFCM: user.fcm_token });

//     await sendNotificationEmail({
//       to: user.email,
//       subject,
//       template: "mail_template",
//       context: {
//         title: subject,
//         message,
//       },
//     });


//     const admins = await prisma.admin.findMany();
//     await Promise.all(
//       admins.map(async (admin) => {
//         await createNormalNotificationForAdmin({
//           toAdminId: admin.id,
//           byUserId: user.id,
//           title: subject,
//           content: `Profile for user ${user.full_name} has been ${newStatus === 1 ? "reactivated" : "deactivated"
//             } by an admin.`,
//         });
//       })
//     );

//     return res.status(200).json({
//       message: `Your profile has been ${newStatus === 1 ? "Activated" : "Deactivated"} by the admin team.`,
//       status: 200,
//       success: true,
//       updatedUser,
//     });
//   } catch (error) {
//     console.error("Error:", error);
//     return res.status(500).json({
//       success: false,
//       message: "Internal server error",
//       status: 500,
//       error: error.message,
//     });
//   }
// }

export async function toggleUserStatusByAdmin(req, res) {
  try {
    const { id } = req.params;


    const user = await prisma.user.findUnique({
      where: { id: parseInt(id) },
    });

    if (!user) {
      return res.status(404).json({
        message: "User not found.",
        success: false,
        status: 404,
      });
    }

    const newStatus = user.status === 1 ? 0 : 1;

    const updatedUser = await prisma.user.update({
      where: { id: parseInt(id) },
      data: { status: newStatus },
    });


    let subject, message;
    if (newStatus === 1) {
      subject = "Your profile Has Been Reactivated";
      message = `Hello ${user.full_name},

Your profile has been reactivated. You can now continue to use the app as normal. 
Thank you for your patience.
Support Team`;
    } else {
      subject = "Your profile Has Been Deactivated";
      message = `Hello ${user.full_name},

Your profile has been Deactivated by our team. This means you will no longer appear in searches or interact with other users until it is re-enabled. If you believe this was in error or need further information, please contact support.  
Support Team.`;
    }

    await sendNotification({
      toUserIds: user.id,
      title: subject,
      content: message,
      sendFCM: user.fcm_token,
    });


    await sendNotificationEmail({
      to: user.email,
      subject,
      template: "mail_template",
      context: {
        title: subject,
        message,
      },
    });


    // const notification = await sendNotification({ toUserIds: user.id, title: 'Account Deactivated', content: `Your profile has been deactivated by our team.`, sendFCM: user.fcm_token });

    // await sendNotificationEmail({
    //   to: user.email,
    //   subject,
    //   template: "mail_template",
    //   context: {
    //     title: subject,
    //     message,
    //   },
    // });


    const admins = await prisma.admin.findMany();
    await Promise.all(
      admins.map(async (admin) => {
        await createNormalNotificationForAdmin({
          toAdminId: admin.id,
          byUserId: user.id,
          title: subject,
          content: `Profile for user ${user.full_name} has been ${newStatus === 1 ? "reactivated" : "deactivated"
            } by an admin.`,
        });
      })
    );

    return res.status(200).json({
      message: `Your profile has been ${newStatus === 1 ? "Activated" : "Deactivated"} by the admin team.`,
      status: 200,
      success: true,
      updatedUser,
    });
  } catch (error) {
    console.error("Error:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
      status: 500,
      error: error.message,
    });
  }
}

// export async function toggleUserStatusByAdmin(req, res) {
//   try {
//     const { id } = req.params;

//     // Find the notification
//     const notification = await prisma.notification.findUnique({
//       where: { id: parseInt(id) },
//       include: { byUser: true }, // to access user details
//     });

//     if (!notification) {
//       return res.status(404).json({
//         message: "Notification not found.",
//         success: false,
//         status: 404,
//       });
//     }

//     const newStatus = notification.status === 1 ? 0 : 1;

//     const updatedNotification = await prisma.notification.update({
//       where: { id: parseInt(id) },
//       data: { status: newStatus },
//       include: { user: true },
//     });

//     const user = updatedNotification.user;

//     // ✅ Prepare subject + message for email
//     let subject, message;
//     if (newStatus === 1) {
//       subject = "Your Notification Has Been Reactivated";
//       message = `Hello ${user.full_name},

// A notification that was previously deactivated has now been reactivated by our team. You can view it again in your account.

// Support Team`;
//     } else {
//       subject = "Your Notification Has Been Deactivated";
//       message = `Hello ${user.full_name},

// A notification has been deactivated by our team. You will no longer see it in your account until it is re-enabled.

// If you believe this was an error, please contact support.
// Support Team.`;
//     }

//     // ✅ Send push + DB notification to user
//     await sendNotification({
//       toUserIds: user.id,
//       title: subject,
//       content: message,
//       sendFCM: user.fcm_token,
//     });

//     // ✅ Send email to user
//     await sendNotificationEmail({
//       to: user.email,
//       subject,
//       template: "mail_template",
//       context: {
//         title: subject,
//         message,
//       },
//     });

//     // ✅ Notify all admins
//     const admins = await prisma.admin.findMany();
//     await Promise.all(
//       admins.map(async (admin) => {
//         await createNormalNotificationForAdmin({
//           toAdminId: admin.id,
//           byUserId: user.id,
//           title: subject,
//           content: `Notification for user ${user.full_name} has been ${newStatus === 1 ? "reactivated" : "deactivated"
//             } by an admin.`,
//         });
//       })
//     );

//     return res.status(200).json({
//       message: `Notification has been ${newStatus === 1 ? "Reactivated" : "Deactivated"
//         } successfully.`,
//       status: 200,
//       success: true,
//       updatedNotification,
//     });
//   } catch (error) {
//     console.error("Error:", error);
//     return res.status(500).json({
//       success: false,
//       message: "Internal server error",
//       status: 500,
//       error: error.message,
//     });
//   }
// }



// export async function toggleUserStatusByAdmin(req, res) {
//   try {
//     const { id } = req.params;

//     await prisma.user.findUnique({
//       where: { id: req.user.id },
//     });

//     const user = await prisma.user.findUnique({ where: { id: parseInt(id) } });

//     if (!user) {
//       return res.status(404).json({ message: 'User not found.', success: false, status: 404 });
//     }

//     const newStatus = user.status === 1 ? 0 : 1;

//     const updatedUser = await prisma.user.update({
//       where: { id: parseInt(id) },
//       data: { status: newStatus },
//     });

//     return res.status(200).json({ message: `User  ${newStatus === 1 ? 'Activated' : 'Deactivated'} Successfully`, status: 200, success: true });
//     // return res.status(200).json({ message: `User status updated Successfully`, updatedUser });
//   } catch (error) {
//     console.log('error', error)
//     return res.status(500).json({
//       success: false,
//       message: "Internal server error",
//       status: 500,
//       error
//     });
//   }
// };

export async function toggleAssetsStatusByAdmin(req, res) {
  try {
    const { id } = req.params;

    const asset = await prisma.asset.findUnique({ where: { id: parseInt(id) } });

    if (!asset) {
      return res.status(404).json({ message: 'Asset not found.', success: false, status: 404 });
    }

    const newStatus = asset.blockStatus === 1 ? 0 : 1;

    const updatedAsset = await prisma.asset.update({
      where: { id: parseInt(id) },
      data: { blockStatus: newStatus },
    });

    const user = await prisma.user.findUnique({ where: { id: asset.userId } });
    if (newStatus === 1) {
      if (user.email) {
        const mail = await sendNotificationEmail({
          to: user.email, subject: "Asset Reactivated", template: "mail_template", context: {
            title: "Item reactivated", message: `Hello ${user.full_name},<br><br>
    Your listed asset '<strong>${asset.AssetName}</strong>' (Ref #${asset.UIC}) has been reactivated and is once again visible in search results and listings. Thank you for your patience.`
          },
        });
      }

      const notification = await sendNotification({ toUserIds: user.id, title: 'Asset Reactivated', content: `Your asset ‘${asset.AssetName}’ has been reactivated and is now visible to other users.`, sendFCM: user.fcm_token, data: JSON.stringify({ assetId: asset.id }) });


      const admin = await prisma.admin.findMany();
      await Promise.all(admin.map(async (admin) => {
        const adminNotification = await createNormalNotificationForAdmin({ toAdminId: admin.id, byUserId: user.id, title: 'Asset Reactivated', content: `Asset ‘${asset.AssetName}’ (Ref #${asset.UIC}) belonging to User ${user.full_name} has been reactivated.` });
      }))
    } else {
      if (user.email) {
        const mail = await sendNotificationEmail({
          to: user.email, subject: "Asset deactivated due to suspicious activity", template: "mail_template", context: {
            title: "Asset deactivated", message: `Hello ${user.full_name},<br><br>
    Your listed asset '<strong>${asset.AssetName}</strong>' (Ref #${asset.UIC}) has been deactivated due to suspicious activity. 
    It is no longer visible to other users.<br><br>
    If you believe this decision was made in error, please reply to this message or 
    contact support for review.` },
        });
      }

      const notification = await sendNotification({ toUserIds: user.id, title: 'Asset deactivated', content: `One of your assets has been deactivated due to suspicious activity. Please check your email for details.`, sendFCM: user.fcm_token, data: JSON.stringify({ assetId: asset.id }) });


      const admin = await prisma.admin.findMany();
      await Promise.all(admin.map(async (admin) => {
        const adminNotification = await createNormalNotificationForAdmin({ toAdminId: admin.id, byUserId: user.id, title: 'Asset deactivated', content: `Asset ‘${asset.AssetName}’ (Ref #${asset.UIC}) belonging to User ${user.full_name} has been deactivated following suspicious activity.` });
      }))
    }

    return res.status(200).json({ message: `Asset  ${newStatus === 1 ? 'Activated' : 'Deactivated'} Successfully`, status: 200, success: true });
  } catch (error) {
    console.error('Error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      status: 500,
      error,
    });
  }
};

export async function getPlans(req, res) {
  try {
    const plans = await prisma.plan.findMany({
      where: {
        id: {
          not: 1
        }
      }

    })
    return res.status(200).json({
      status: 200,
      message: 'Get All Plans',
      success: true,
      plans
    })
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error: error
    })

  }
}

// new changes 

export async function reviewRequest(req, res) {
  try {
    let { requestId, action } = req.body;
    const schema = Joi.object({
      requestId: Joi.number().required(),
      action: Joi.string().valid("Approved", "Rejected").required()
    });

    requestId = parseInt(requestId);

    const result = schema.validate(req.body);
    if (result.error) {
      const message = result.error.details.map((i) => i.message).join(",");
      return res.json({
        message: result.error.details[0].message,
        error: message,
        missingParams: result.error.details[0].message,
        status: 400,
        success: false,
      });
    }

    const request = await prisma.userUpdateRequests.findUnique({ where: { id: requestId } });
    if (!request) {
      return res.status(404).json({ success: false, message: "Request not found.", status: 404 });
    }

    if (action === "Approved") {
      // Check if email or phone is still available

      if (request.newEmail) {
        const existingUser = await prisma.user.findFirst({
          where: {
            email: request.newEmail
          }
        });
        console.log("approgved ", existingUser)
        if (existingUser) return res.status(400).json({ status: 400, success: false, message: "Email already in use." });
      }
      if (request.newPhone) {
        const existingUser = await prisma.user.findFirst({
          where: {
            phone_no: request.newPhone
          }
        });
        console.log("approgved ", existingUser)
        if (existingUser) return res.status(400).json({ status: 400, success: false, message: "Phone Number   already in use." });
      }

      // Update User
      const user = await prisma.user.findUnique({
        where: {
          id: request.userId
        }
      })
      await prisma.user.update({
        where: { id: request.userId },
        data: {
          email: request.newEmail ? request.newEmail : user.email,
          phone_no: request.newPhone ? request.newPhone : user.phone_no
        }
      });


    }

    await prisma.userUpdateRequests.update({
      where: {
        id: requestId
      },
      data: {
        status: action
      }
    })


    const mail = await sendNotificationEmail({
      to: user.email, subject: "Email/Phone Number Change Approved", template: "mail_template", context: {
        title: "Email/Phone Number Change Approved", message: "Your account has been deleted. We're sorry to see you go. If this wasn’t you, please contact support immediately"
      },
    });


    return res.status(200).json({ status: 200, success: true, message: `Great news — your ${action} update has been approved` });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      message: "Internal Server Error",
      success: false,
      error: error,
    });
  }
}

export async function getReviewRequests(req, res) {
  try {
    const requests = await prisma.userUpdateRequests.findMany({
      where: { status: "Pending" }, include: {
        user: true
      },
      orderBy: {
        createdAt: 'desc'
      }
    });
    return res.status(200).json({ status: 200, success: true, data: requests });

  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error: error
    })

  }
}

export async function reportedAssets(req, res) {
  try {
    const reportedAssets = await prisma.asset.findMany({
      where: { reviewStatus: { not: null } },
      include: {
        ReportAsset: {
          include: {
            user: true,
          },
          orderBy: {
            createdAt: 'desc'
          }
        },
        category: true,
        subCategory: true,
        AssetImages: true,
        user: true,
      },
      orderBy: { id: 'desc' },
    });

    reportedAssets.forEach((asset) => {
      asset.ReportAsset.forEach((report) => {
        if (report.user.avatar_url) {
          report.user.avatar_url = `${baseurl}/images/${report.user.avatar_url}`;
        }
      });

      if (asset.AssetImages.length > 0) {
        asset.AssetImages.forEach((img) => {
          img.image_url = `${baseurl}/images/${img.image_url}`;
        });
      }

      if (asset.user.avatar_url) {
        asset.user.avatar_url = `${baseurl}/images/${asset.user.avatar_url}`;
      }
    });

    return res.status(200).json({
      status: 200,
      message: 'Reported Assets',
      success: true,
      reportedAssets,
      count: reportedAssets.length,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error,
    });
  }
}

export async function sendAdminFeedback(req, res) {
  try {
    let { assetId, feedback } = req.body;

    const schema = Joi.object({
      assetId: Joi.number().required(),
      feedback: Joi.string().required()
    });

    assetId = parseInt(assetId)

    const result = schema.validate(req.body);
    if (result.error) {
      const message = result.error.details.map((i) => i.message).join(",");
      return res.json({
        message: result.error.details[0].message,
        error: message,
        missingParams: result.error.details[0].message,
        status: 400,
        success: false,
      });
    }

    const asset = await prisma.asset.update({
      where: { id: assetId },
      include: {
        user: true
      },
      data: {
        reviewStatus: 1, // Awaiting user feedback
        adminFeedback: feedback,
      },
    });

    const admin = await prisma.admin.findMany();

    await createNormalNotificationForUser({
      toUserId: asset.userId,
      title: "Asset Resolution",
      byAdminId: admin[0].id,
      data: {},
      type: "Admin_Feebback",
      content: feedback
    })
    await sendNotificationRelateToAppToUser({
      token: asset.user.fcm_token,
      title: "Asset Resolution",
      toUserId: asset.userId,
      body: feedback,
      data: {},
      type: "Admin_Feebback",
    })



    return res.status(200).json({
      status: 200,
      message: ' Feedback sent successfully to asset owner .',
      success: true,
      asset,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error,
    });
  }
}

export async function sendNotificationToUsersBulk(req, res) {
  try {
    const { title, body } = req.body;
    const schema = Joi.alternatives(
      Joi.object({
        title: Joi.string().required(),
        body: Joi.string().required(),
      })
    );
    console.log(req.body);
    const result = schema.validate(req.body);
    if (result.error) {
      const message = result.error.details.map((i) => i.message).join(",");
      return res.json({
        message: result.error.details[0].message,
        error: message,
        missingParams: result.error.details[0].message,
        status: 400,
        success: false,
      });
    }

    const users = await prisma.user.findMany({
    });
    console.log(">>>>>>", users.length)
    const admin = await prisma.admin.findMany();
    await Promise.all(users.map(async (user) => {
      await createNormalNotificationForUser({
        toUserId: user.id,
        title: title,
        byAdminId: admin[0].id,
        data: {},
        type: "Bulk_Notification",
        content: body
      })
      await sendNotificationRelateToAppToUser({
        token: user.fcm_token,
        title: title,
        toUserId: user.id,
        body: body,
        data: {},
        type: "Bulk_Notification",
      })
    }))
    return res.status(200).json({
      status: 200,
      message: 'Notification Sent Successfully to all users',
      success: true,
    })


  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 200,
      message: 'Internal Server Error',
      success: false,
      error: error
    })

  }




}

export async function sendNotificationToUser(req, res) {
  try {
    const { title, body, userId } = req.body;
    const schema = Joi.alternatives(
      Joi.object({
        title: Joi.string().required(),
        body: Joi.string().required(),
        userId: Joi.number().integer().required(),
      })
    );
    console.log(req.body);
    const result = schema.validate(req.body);
    if (result.error) {
      const message = result.error.details.map((i) => i.message).join(",");
      return res.json({
        message: result.error.details[0].message,
        error: message,
        missingParams: result.error.details[0].message,
        status: 400,
        success: false,
      });
    }

    const user = await prisma.user.findUnique({
      where: {
        id: parseInt(userId)
      }
    });
    const admin = await prisma.admin.findMany();
    await createNormalNotificationForUser({
      toUserId: user.id,
      title: title,
      byAdminId: admin[0].id,
      data: {},
      type: "Single_Notification",
      content: body
    })
    await sendNotificationRelateToAppToUser({
      token: user.fcm_token,
      title: title,
      toUserId: user.id,
      body: body,
      data: {},
      type: "Single_Notification",
    })
    return res.status(200).json({
      status: 200,
      message: 'Notification sent successfully.',
      success: true,
    })


  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 200,
      message: 'Internal Server Error',
      success: false,
      error: error
    })

  }




}

export async function updatePlan(req, res) {
  try {
    const { planId, amount, ngn, usd, inr, gbp } = req.body;
    const schema = Joi.alternatives(
      Joi.object({
        planId: Joi.number().integer().required(),
        inr: Joi.number().precision(2).optional(),
        ngn: Joi.number().precision(2).optional(),
        usd: Joi.number().precision(2).optional(),
        gbp: Joi.number().precision(2).optional(),
        amount: Joi.number().precision(2).optional(),
      })
    );
    console.log(req.body);
    const result = schema.validate(req.body);
    if (result.error) {
      const message = result.error.details.map((i) => i.message).join(",");
      return res.json({
        message: result.error.details[0].message,
        error: message,
        missingParams: result.error.details[0].message,
        status: 400,
        success: false,
      });
    }
    const plan = await prisma.plan.findUnique({
      where: {
        id: parseInt(planId)
      }
    })
    if (!plan) {
      return res.status(404).json({
        status: 404,
        message: 'Plan Not Found',
        success: false,
      })
    }
    await prisma.plan.update({
      where: {
        id: parseInt(planId)
      }
      , data: {
        inr: inr ? inr : plan.inr,
        ngn: ngn ? ngn : plan.ngn,
        usd: usd ? usd : plan.usd,
        amount: amount ? amount : plan.amount,
        gbp: gbp ? gbp : plan.gbp
      }
    })
    return res.status(200).json({
      status: 200,
      success: true,
      message: 'Plan Updated Successfully',
      success: true,
    })
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error: error
    })

  }
}
export const updatecms = async (req, res) => {
  const {
    type,
    content
  } = req.body;

  const schema = Joi.object({
    type: Joi.string().valid('PRIVACY', 'TERMS').required(),
    content: Joi.string().required(),
  });

  const { error } = schema.validate(req.body);
  if (error) {
    const message = error.details.map((i) => i.message).join(", ");
    return res.status(400).json({
      message: message,
      missingParams: error.details[0].message,
      status: 400,
      success: false,
    });
  }

  try {
    const cms = await prisma.termsAndPrivacy.update({
      where: { type: type },
      data: {
        content: content,
      },
    });

    const message = type == "PRIVACY" ? "Privacy Policy Updated Successfully " : "Terms of Service Updated Successfully"

    return res.status(200).json({
      status: 200,
      success: true,
      message: message,
      data: cms,
    });

  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error: error.message,
    });
  }
};

export const getcms = async (req, res) => {
  try {
    const {
      type,
    } = req.body;

    const schema = Joi.object({
      type: Joi.string().valid('PRIVACY', 'TERMS').required(),
    });

    const { error } = schema.validate(req.body);
    if (error) {
      const message = error.details.map((i) => i.message).join(", ");
      return res.status(400).json({
        message: message,
        missingParams: error.details[0].message,
        status: 400,
        success: false,
      });
    }
    const data = await prisma.termsAndPrivacy.findFirst({
      where: {
        type: type
      }
    });

    res.status(200).json({
      success: true,
      status: 200,
      message: 'Blogs',
      data
    });
  } catch (error) {
    console.log(error);
    res.status(500).json({
      success: false,
      status: error,
      message: 'Internal Server Error',
      error: error
    });
  }
}


export const updateLabel = async (req, res) => {
  const {
    type,
    content
  } = req.body;

  const schema = Joi.object({
    type: Joi.string().valid('MONITOR', 'LOCK', 'PROMOTE', 'ASSET').required(),
    content: Joi.string().required(),
  });

  const { error } = schema.validate(req.body);
  if (error) {
    const message = error.details.map((i) => i.message).join(", ");
    return res.status(400).json({
      message: message,
      missingParams: error.details[0].message,
      status: 400,
      success: false,
    });
  }

  try {
    const cms = await prisma.label.update({
      where: { type: type },
      data: {
        content: content,
      },
    });
    const message = type == "ASSET" ? "Promoted Asset Content Updated Successfully " : "Label Content Updated Successfully"
    return res.status(200).json({
      status: 200,
      message: message,
      success: true,
      data: cms,
    });

  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      message: 'Internal Server Error',
      success: false,
      error: error.message,
    });
  }
};

export const getLabels = async (req, res) => {
  try {

    const data = await prisma.label.findMany({
    });

    res.status(200).json({
      success: true,
      status: 200,
      message: 'Lables',
      data
    });
  } catch (error) {
    console.log(error);
    res.status(500).json({
      success: false,
      status: error,
      message: 'Internal Server Error',
      error: error
    });
  }
}


// ================== CREATE ADMIN ==================
export const createAdmin = async (req, res) => {
  try {
    const { email, password, features, phone_no, role, full_name } = req.body;

    const adminsEmail = await prisma.admin.findUnique({
      where: { email: email },
    });

    const adminsPhone = await prisma.admin.findFirst({
      where: { phone_no: phone_no },
    });

    if (adminsEmail) {
      return res.status(400).json({
        success: false,
        message: "Email already exists",
      });
    }

    if (adminsPhone) {
      return res.status(400).json({
        success: false,
        message: "Phone number already exists",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const subAdmin = await prisma.admin.create({
      data: {
        email,
        password: hashedPassword,
        phone_no,
        role,
        full_name,
        Permission: {
          create: features.map((featureId) => ({
            featureId
          }))
        }
      },
      include: {
        Permission: { include: { feature: true } }
      }
    });

    res.status(201).json({
      success: true,
      message: "Sub-admin created successfully",
      data: subAdmin
    });
  } catch (error) {
    console.error("Create SubAdmin Error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};


// ================== GET ALL ADMINS ==================
export async function getAdmins(req, res) {
  try {

    if (req.user.role !== "ADMIN") {
      return res.status(403).json({
        status: 403,
        success: false,
        message: "Only Admin can view all Admins",
      });
    }

    const admins = await prisma.admin.findMany({
      where: { role: 'SUBADMIN' },
      orderBy: { id: 'desc' },
      include: { Permission: { include: { feature: true } } }
    });

    return res.json({
      status: 200,
      success: true,
      message: "SubAdmin Fetched Successfully",
      data: admins,
    });

  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      success: false,
      message: "Internal Server Error",
      error,
    });
  }
}


// ================== UPDATE ADMIN ==================
export const updateAdmin = async (req, res) => {
  try {
    // const { id } = req.params;
    const { email, password, features, phone_no, role, id } = req.body;

    const existingAdmin = await prisma.admin.findUnique({
      where: { id: Number(id) },
      include: { Permission: true }
    });

    if (!existingAdmin) {
      return res.status(404).json({
        success: false,
        message: "Admin not found",
      });
    }

    const adminsPhone = await prisma.admin.findFirst({
      where: {
        phone_no: phone_no,
        NOT: {
          id: Number(id),   // id you want to exclude
        }
      },
    });

    if (adminsPhone) {
      return res.status(400).json({
        success: false,
        message: "Phone number already exists",
      });
    }


    let hashedPassword = existingAdmin.password;
    if (password) {
      hashedPassword = await bcrypt.hash(password, 10);
    }

    const updatedAdmin = await prisma.admin.update({
      where: { id: Number(id) },
      data: {
        email,
        password: hashedPassword,
        phone_no,
        role,
        Permission: {
          deleteMany: {},
          create: features?.map((featureId) => ({
            featureId: Number(featureId)
          })) || []
        }
      },
      include: {
        Permission: { include: { feature: true } }
      }
    });

    res.status(200).json({
      success: true,
      message: "Admin updated successfully",
      data: updatedAdmin,
    });
  } catch (error) {
    console.error("Update Admin Error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// ================== DELETE ADMIN ==================
export async function deleteAdmin(req, res) {
  try {
    const { id } = req.params;

    const admin = await prisma.admin.findUnique({ where: { id: parseInt(id) } });
    if (!admin) {
      return res.status(404).json({
        status: 404,
        success: false,
        message: "Admin Not Found",
      });
    }

    // // ✅ Only SuperAdmin can delete another Admin
    // if (req.user.role !== "SUBADMIN") {
    //   return res.status(403).json({
    //     status: 403,
    //     success: false,
    //     message: "Only SuperAdmin can delete Admins",
    //   });
    // }

    await prisma.admin.delete({ where: { id: parseInt(id) } });

    return res.json({
      status: 200,
      success: true,
      message: "Admin Deleted Successfully",
    });

  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      success: false,
      message: "Internal Server Error",
      error,
    });
  }
}


export const getFeatures = async (req, res) => {
  try {
    const features = await prisma.feature.findMany({
      include: {
        permissions: true,
      },
      orderBy: {
        id: 'asc',
      },
    });

    const filteredFeatures = features.filter(
      (f) => f.name && f.name.trim().toLowerCase() !== 'dashboard'
    );

    res.status(200).json({
      success: true,
      status: 200,
      message: 'Labels',
      features: filteredFeatures,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      status: 500,
      message: 'Internal Server Error',
      error: error.message,
    });
  }
};

export async function privacyPolicy(req, res) {
  res.sendFile(path.join(__dirname, '../view/privacy.html'));
}

export async function getAllContactUs(req, res) {
  try {
    const data = await prisma.contactUs.findMany({
      orderBy: [{ created_at: "desc" }, { id: "desc" }],
    });

    return res.status(200).json({
      success: true,
      status: 200,
      message: "Contact-Us submissions fetched successfully.",
      data,
      count: data.length,
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: 500,
      success: false,
      message: "Internal Server Error",
      error,
    });
  }
}
